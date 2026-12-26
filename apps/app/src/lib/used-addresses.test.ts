import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { rememberAddress, wasAddressUsed } from "./used-addresses.ts";

const first = new Uint8Array(43).fill(1);
const second = new Uint8Array(43).fill(2);

function useStorage(storage: Partial<Storage>) {
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

test("knows the addresses that were used, and stores only marks of them", () => {
  const items = new Map<string, string>();
  useStorage({
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  });
  assert.equal(wasAddressUsed(first), false);
  for (const address of [first, second, first]) rememberAddress(address);
  assert.deepEqual([wasAddressUsed(first), wasAddressUsed(second)], [true, true]);
  assert.match([...items.values()].join(), /^[\da-f]{16} [\da-f]{16}$/);
});

test("does not stop anything when the browser blocks storage", () => {
  const blocked = () => {
    throw new DOMException("Blocked", "SecurityError");
  };
  useStorage({ getItem: blocked, setItem: blocked });
  rememberAddress(first);
  assert.equal(wasAddressUsed(first), false);
});
