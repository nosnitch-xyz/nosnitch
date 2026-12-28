import { concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { emptyHistory, extendHistory, orchardAddress } from "@nosnitch/zcash";
import { payoutTransaction } from "../../../packages/zcash/src/fake-payout.ts";
import { encodeMessage } from "../../../packages/zcash/src/protobuf.ts";
import vectors from "../../../packages/zcash/src/test-vectors/unified-address.json" with {
  type: "json",
};
import viewingKeys from "../../../packages/zcash/src/test-vectors/viewing-keys.json" with {
  type: "json",
};

const FILE_START = 3_600_000;
/** The last block in the history file. */
export const FILE_END = 3_700_000;
const DAY = 86_400;

export const now = () => Math.floor(Date.now() / 1000);

export interface TestAddress {
  /** As a wallet shows it, with other receivers. */
  full: string;
  /** As the app writes it. */
  orchardOnly: string;
  receiver: Uint8Array;
}

function testAddress(index: number): TestAddress {
  const vector = vectors[index];
  if (!vector?.orchard) throw new Error(`Test address ${String(index)} has no Orchard receiver`);
  const receiver = hexToBytes(vector.orchard);
  return { full: vector.address, orchardOnly: orchardAddress(receiver), receiver };
}

export const [ALICE, BOB, CAROL] = [testAddress(0), testAddress(1), testAddress(3)];

/** Another address in Carol's wallet. */
export const CAROL_2 = testAddress(4);
export const [ALICE_KEY, CAROL_KEY] = [viewingKeys[0]?.full ?? "", viewingKeys[7]?.incoming ?? ""];

interface Payout {
  to: TestAddress;
  zatoshi: bigint;
  time: number;
  height: number;
}

/** A gRPC-web answer: every message in a frame, then the status. */
function frames(...messages: Uint8Array[]): Uint8Array {
  const frame = (type: number, data: Uint8Array) => {
    const head = new Uint8Array(5);
    head[0] = type;
    new DataView(head.buffer).setUint32(1, data.length);
    return concatBytes(head, data);
  };
  const status = frame(0x80, utf8ToBytes("grpc-status:0\r\n"));
  return concatBytes(...messages.map((message) => frame(0, message)), status);
}

/** The history file and both light servers. A test changes the fields while the page runs. */
export class ZcashNetwork {
  isUp = true;
  tip = FILE_END + 2;
  /** Payouts that the history file already has. */
  readonly filed: Payout[] = [
    // Someone else got two, so there is always something to show.
    { to: CAROL, zatoshi: 150_000_000n, time: now() - 9 * DAY, height: FILE_START + 1 },
    { to: CAROL, zatoshi: 30_000_000n, time: now() - 2 * DAY, height: FILE_START + 2 },
  ];
  /** Newer payouts, which only the light servers have. */
  readonly #mined: Payout[] = [];

  /** Puts a payout into a new block. Returns the block's height. */
  mine(to: TestAddress, zatoshi: bigint): number {
    const height = this.tip + 1;
    this.#mined.push({ to, zatoshi, time: now(), height });
    this.tip = height + 1;
    return height;
  }

  historyFile(): Uint8Array {
    const rows = this.filed.map(({ to, ...payout }) => ({ receiver: to.receiver, ...payout }));
    return extendHistory(emptyHistory(FILE_START), rows, FILE_END);
  }

  answer(method: string | undefined): Uint8Array {
    if (method === "GetLatestBlock") return frames(encodeMessage({ 1: this.tip }));
    if (method === "GetBlock") return frames(encodeMessage({ 5: now() }));
    const transactions = this.#mined.map(({ to, zatoshi, height }) =>
      encodeMessage({ 1: payoutTransaction(to.receiver, zatoshi), 2: height }),
    );
    return frames(...transactions);
  }
}
