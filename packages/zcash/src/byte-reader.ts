/** Reads bytes front to back and throws a RangeError when they run out. */
export class ByteReader {
  readonly #bytes: Uint8Array;
  #offset = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }

  get done(): boolean {
    return this.#offset === this.#bytes.length;
  }

  take(length: number): Uint8Array {
    const end = this.#offset + length;
    if (end > this.#bytes.length) throw new RangeError("Unexpected end of data");
    const part = this.#bytes.subarray(this.#offset, end);
    this.#offset = end;
    return part;
  }

  /** Little-endian unsigned integer of up to 6 bytes. */
  uint(length: number): number {
    return this.take(length).reduceRight((value, byte) => value * 256 + byte, 0);
  }

  /** Bitcoin's variable-length integer. */
  compactSize(): number {
    const first = this.uint(1);
    if (first < 253) return first;
    if (first === 255) throw new RangeError("Size is too large");
    return this.uint(first === 253 ? 2 : 4);
  }
}
