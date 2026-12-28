import { readFileSync } from "node:fs";
import { type BrowserContext, test as base, expect, type Page, type Route } from "@playwright/test";
import { ONE_CLICK_KEY } from "../src/lib/one-click/signature.ts";
import { BnbWallet } from "./bnb-wallet.ts";
import { OneClick, TEST_KEY } from "./one-click.ts";
import { ZcashNetwork } from "./zcash-network.ts";

const NGINX = readFileSync(
  new URL("../../../deploy/container-nginx.conf", import.meta.url),
  "utf8",
);
/** The rules that the real site sends. */
const [, CONTENT_SECURITY_POLICY = ""] = /app\.nosnitch\.xyz "([^"]+)"/.exec(NGINX) ?? [];

const ONE_CLICK = "https://1click.chaindefuser.com";
const LIGHT_SERVERS = ["https://zcashwebrpc.deltarpc.com", "https://zjs.zec.rocks"];
const BNB_SERVERS = ["https://bsc-dataseed.bnbchain.org", "https://bsc-rpc.publicnode.com"];
const CORS = { "access-control-allow-origin": "*", "access-control-expose-headers": "*" };

declare global {
  interface Window {
    skipped: number;
  }
}

/** Runs in the page: asks every half second instead of every 10 or 20, and can skip time. */
function speedUp() {
  window.skipped = 0;
  const now = Date.now.bind(Date);
  Date.now = () => now() + window.skipped;
  const setRealTimeout = window.setTimeout.bind(window);
  const setFastTimeout = (run: () => void, ms = 0) =>
    setRealTimeout(run, ms >= 10_000 && ms <= 120_000 ? 500 : ms);
  window.setTimeout = setFastTimeout as typeof window.setTimeout;
}

/**
 * Everything outside the page. Nothing in a test reaches the internet. `problems` collects what must
 * never happen, whatever the test is about.
 */
export class World {
  readonly oneClick = new OneClick();
  readonly zcash = new ZcashNetwork();
  readonly wallet = new BnbWallet();
  readonly problems: string[] = [];
  #skipped = 0;

  async install(context: BrowserContext): Promise<void> {
    await context.addInitScript(speedUp);
    await this.wallet.install(context);
    await context.route("**/*", (route) => this.#answer(route));
    context.on("request", (request) => {
      // Addresses and invoices must stay out of every URL that leaves the browser. Viewing keys must
      // not leave it at all.
      if (/u1[\da-z]{20}|#./.test(request.url())) this.problems.push(`Sent: ${request.url()}`);
      if (/uview1|uivk1/.test(request.url() + (request.postData() ?? "")))
        this.problems.push(`Sent a viewing key to ${request.url()}`);
    });
    context.on("weberror", (error) => this.problems.push(String(error.error())));
    context.on("console", (message) => {
      const isBad = message.type() === "error" || message.type() === "warning";
      // Tests break the network on purpose.
      const isNetwork = message.text().startsWith("Failed to load resource");
      if (isBad && !isNetwork) this.problems.push(message.text());
    });
  }

  /** Moves the clocks of the page and of our server. */
  async skip(page: Page, minutes: number): Promise<void> {
    this.#skipped += minutes * 60_000;
    await page.evaluate((skipped) => {
      window.skipped = skipped;
    }, this.#skipped);
  }

  async #answer(route: Route): Promise<void> {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    if (origin === "http://localhost:4175") return this.#serve(route, pathname);
    if (LIGHT_SERVERS.includes(origin)) return this.#answerZcash(route, pathname);
    if (origin === ONE_CLICK) {
      const answer = this.oneClick.answer(pathname, request.postDataJSON());
      return answer ? route.fulfill({ ...answer, headers: CORS }) : route.abort();
    }
    if (BNB_SERVERS.includes(origin)) {
      const { method } = request.postDataJSON() as { method: string };
      return route.fulfill({ json: { result: this.wallet.publicAnswer(method) }, headers: CORS });
    }
    this.problems.push(`Unexpected request to ${origin}`);
    return route.abort();
  }

  #answerZcash(route: Route, pathname: string): Promise<void> {
    if (!this.zcash.isUp) return route.abort();
    const body = Buffer.from(this.zcash.answer(pathname.split("/").at(-1)));
    return route.fulfill({ body, contentType: "application/grpc-web+proto", headers: CORS });
  }

  /** Our own server. The files come from the real build. */
  async #serve(route: Route, pathname: string): Promise<void> {
    if (pathname === "/payouts.bin")
      return route.fulfill({ body: Buffer.from(this.zcash.historyFile()) });
    if (route.request().method() === "HEAD") {
      const date = new Date(Date.now() + this.#skipped).toUTCString();
      return route.fulfill({ headers: { date } });
    }
    if (pathname.endsWith(".js")) {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll(ONE_CLICK_KEY, TEST_KEY);
      return route.fulfill({ response, body });
    }
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    const headers = {
      ...response.headers(),
      "content-security-policy": CONTENT_SECURITY_POLICY,
      "referrer-policy": "no-referrer",
    };
    return route.fulfill({ response, headers });
  }
}

/** Gives every test its own world, and checks afterwards that nothing went wrong in it. */
export const test = base.extend<{ world: World }>({
  world: [
    async ({ context }, use) => {
      const world = new World();
      await world.install(context);
      await use(world);
      expect(world.problems).toEqual([]);
    },
    { auto: true },
  ],
});

/** Waits until the page shows a text. It may be split over several elements. */
export async function see(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator("main")).toContainText(text, { timeout: 15_000 });
}

export async function dontSee(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator("main")).not.toContainText(text);
}

export async function press(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole("button", { name }).click();
}
