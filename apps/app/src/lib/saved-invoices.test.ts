import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { invoice, otherAddress } from "../pay/fake-world.ts";
import { encodeInvoice, type Invoice } from "./invoice-link.ts";
import { getSavedInvoices, readInvoices, removeInvoice, saveInvoice } from "./saved-invoices.ts";

const first: Invoice = { ...invoice, from: "Ana Šimić", note: "Logo design, second half" };
const second: Invoice = { ...first, address: otherAddress, amount: "1250.50", note: "" };

function useStorage(storage: Partial<Storage>) {
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}

function useWorkingStorage() {
  const items = new Map<string, string>();
  useStorage({
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  });
  return items;
}

const notes = () => readInvoices(getSavedInvoices()).map(({ note, amount }) => [note, amount]);

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

test("lists saved invoices with the newest first, and removes one", () => {
  useWorkingStorage();
  assert.deepEqual(notes(), []);
  assert.deepEqual([saveInvoice(first), saveInvoice(second)], [true, true]);
  assert.deepEqual(notes(), [
    ["", "1250.50"],
    ["Logo design, second half", "20"],
  ]);
  removeInvoice(encodeInvoice(second));
  assert.deepEqual(notes(), [["Logo design, second half", "20"]]);
});

test("skips an invoice it cannot read, and keeps it for a version that can", () => {
  const items = useWorkingStorage();
  items.set("invoices", "2fromthefuture");
  saveInvoice(first);
  assert.equal(notes().length, 1);
  assert.match(items.get("invoices") ?? "", /^2fromthefuture /);
});

test("says so when the browser does not save", () => {
  const blocked = () => {
    throw new DOMException("Blocked", "SecurityError");
  };
  useStorage({ getItem: blocked, setItem: blocked });
  assert.equal(saveInvoice(first), false);
  assert.deepEqual(notes(), []);
});
