export type AddressKind = "shielded" | "transparent" | "unknown";

// ponytail: looks at the mainnet prefix only. A typo still passes, and a unified address may
// also carry a transparent receiver. Decode and check the checksum before matching payouts.
export function addressKind(address: string): AddressKind {
  const value = address.trim();
  if (/^(u1|zs1)[02-9ac-hj-np-z]+$/.test(value)) return "shielded";
  if (/^t[13][1-9A-HJ-NP-Za-km-z]{33}$/.test(value)) return "transparent";
  return "unknown";
}
