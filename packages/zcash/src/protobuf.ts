import { concatBytes } from "@noble/hashes/utils.js";
import { ByteReader } from "./byte-reader.ts";

type Value = number | Uint8Array;

const WIRE_VARINT = 0;
const WIRE_BYTES = 2;

function encodeVarint(value: number): Uint8Array {
  const bytes: number[] = [];
  let rest = value;
  for (; rest > 127; rest = Math.floor(rest / 128)) bytes.push((rest % 128) + 128);
  return Uint8Array.of(...bytes, rest);
}

function decodeVarint(reader: ByteReader): number {
  let value = 0;
  for (let factor = 1; ; factor *= 128) {
    const byte = reader.uint(1);
    value += (byte % 128) * factor;
    if (byte < 128) return value;
  }
}

/** Encodes a protobuf message from its field numbers and values. */
export function encodeMessage(fields: Record<number, Value>): Uint8Array {
  const parts = Object.entries(fields).flatMap(([field, value]) => {
    const tag = Number(field) * 8;
    return typeof value === "number"
      ? [encodeVarint(tag + WIRE_VARINT), encodeVarint(value)]
      : [encodeVarint(tag + WIRE_BYTES), encodeVarint(value.length), value];
  });
  return concatBytes(...parts);
}

/** Decodes a protobuf message that has only integer and byte fields. */
export function decodeMessage(bytes: Uint8Array): Map<number, Value> {
  const reader = new ByteReader(bytes);
  const fields = new Map<number, Value>();
  while (!reader.done) {
    const tag = decodeVarint(reader);
    const field = Math.floor(tag / 8);
    const wireType = tag % 8;
    if (wireType === WIRE_VARINT) fields.set(field, decodeVarint(reader));
    else if (wireType === WIRE_BYTES) fields.set(field, reader.take(decodeVarint(reader)));
    else throw new Error(`Unsupported protobuf wire type ${String(wireType)}`);
  }
  return fields;
}
