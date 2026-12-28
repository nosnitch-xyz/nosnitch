import assert from "node:assert/strict";
import { test } from "node:test";
import { walletApps } from "./wallet-apps.ts";

const parameter = (link: string, name: string) => new URL(link).searchParams.get(name) ?? "";

test("opens the empty payment page in each wallet", () => {
  const page = "https://app.nosnitch.xyz/pay";
  const [binance, metaMask, trust, okx] = walletApps("https://app.nosnitch.xyz").map(
    ({ href }) => href,
  );
  assert(binance && metaMask && trust && okx);

  const inBinance = atob(parameter(binance, "_dp"));
  assert.match(inBinance, /^bnc:\/\/app\.binance\.com\/mp\/app\?/);
  assert.equal(atob(parameter(inBinance, "startPagePath")), "/pages/browser/index");
  assert.equal(atob(parameter(inBinance, "startPageQuery")), `url=${page}&defaultChainId=56`);

  assert.equal(metaMask, "https://link.metamask.io/dapp/app.nosnitch.xyz/pay");
  assert.equal(parameter(trust, "url"), page);
  assert.equal(
    parameter(okx, "deeplink"),
    `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(page)}`,
  );
});
