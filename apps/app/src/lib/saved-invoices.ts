import { decodeInvoice, encodeInvoice, type Invoice } from "./invoice-link.ts";
import { savedText } from "./saved-text.ts";

export interface SavedInvoice extends Invoice {
  /** The part of its link after "#", which is also what the browser stores. */
  fragment: string;
}

const storage = savedText("invoices");

export const { subscribe: subscribeToInvoices, get: getSavedInvoices } = storage;

const savedFragments = () => getSavedInvoices()?.split(" ").filter(Boolean) ?? [];

/** Reads the list, newest first. Leaves out what this version cannot read, but does not delete it. */
export function readInvoices(saved: string | null): SavedInvoice[] {
  const invoices = (saved ?? "").split(" ").flatMap((fragment) => {
    const invoice = decodeInvoice(fragment);
    return invoice ? [{ ...invoice, fragment }] : [];
  });
  return invoices.toReversed();
}

/** Keeps an invoice in this browser. Returns false if the browser does not allow it. */
export function saveInvoice(invoice: Invoice): boolean {
  try {
    storage.set([...savedFragments(), encodeInvoice(invoice)].join(" "));
    return true;
  } catch {
    return false;
  }
}

export function removeInvoice(fragment: string): void {
  storage.set(
    savedFragments()
      .filter((saved) => saved !== fragment)
      .join(" "),
  );
}
