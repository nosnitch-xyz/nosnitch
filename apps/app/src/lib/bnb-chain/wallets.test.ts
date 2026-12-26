import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeProvider } from "./fake-provider.ts";
import { getWallets, subscribeToWallets } from "./wallets.ts";

const ICON = "data:image/svg+xml;base64,PHN2Zy8+";

function announce(info: unknown, provider: unknown = fakeProvider({})) {
  const detail = { info, provider };
  window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
}

test("lists announced wallets, and window.ethereum only without them", () => {
  const page = Object.assign(new EventTarget(), { ethereum: fakeProvider({}) });
  Object.assign(globalThis, { window: page });
  let changes = 0;
  const stop = subscribeToWallets(() => {
    changes += 1;
  });
  assert.deepEqual(
    getWallets().map(({ name }) => name),
    ["Browser wallet"],
  );

  announce({ uuid: "a", name: "Wallet A", icon: ICON });
  announce({ uuid: "b", name: "Wallet B", icon: "https://tracker.example/icon.png" });
  const wallets = getWallets();
  assert.deepEqual(
    wallets.map(({ id, icon }) => [id, icon]),
    [
      ["a", ICON],
      ["b", null],
    ],
  );
  assert.equal(changes, 3);

  announce({ uuid: "a", name: "Not wallet A", icon: ICON });
  announce({ uuid: "c", name: 7, icon: ICON });
  announce({ uuid: "d", name: "No provider", icon: ICON }, {});
  announce(null);
  assert.equal(getWallets(), wallets, "the snapshot stays the same object");

  stop();
  announce({ uuid: "e", name: "Late wallet", icon: ICON });
  assert.equal(changes, 3);
  assert.equal(getWallets().length, 3);
});
