import {
  bridgePayouts,
  chainHeight,
  extendHistory,
  type History,
  historyRange,
} from "@nosnitch/zcash";
import { useEffect, useState } from "react";

const HISTORY_URL = "/payouts.bin";

export type HistoryState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; history: History; newestBlocks: "reading" | "included" | "missing" };

export async function downloadHistory(): Promise<History> {
  // Asks the server whether the file changed, because an old copy means more blocks to read.
  const response = await fetch(HISTORY_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error(`History download failed: HTTP ${String(response.status)}`);
  const history = new Uint8Array(await response.arrayBuffer());
  historyRange(history); // throws if the file is damaged
  return history;
}

/** Reads the blocks that are newer than the file. Asks only for the bridge's own address. */
export async function addNewestBlocks(history: History): Promise<History> {
  const from = historyRange(history).to + 1;
  const to = await chainHeight();
  // The file ends 100 blocks before the tip, so a lower tip means that the servers are stuck.
  if (to < from) throw new Error("The light servers are behind the history file");
  return extendHistory(history, await bridgePayouts(from, to), to);
}

/** Loads all bridge payouts: first the shared file, then the newest blocks. */
export function useHistory(): { state: HistoryState; retry: () => void } {
  const [state, setState] = useState<HistoryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isActive = true;
    const update = (next: HistoryState) => {
      if (isActive) setState(next);
    };
    downloadHistory()
      .then(async (history) => {
        update({ status: "ready", history, newestBlocks: "reading" });
        // Without the newest blocks the file is still useful, so the page only says what is missing.
        const newest = await addNewestBlocks(history).catch(() => null);
        update({
          status: "ready",
          history: newest ?? history,
          newestBlocks: newest ? "included" : "missing",
        });
      })
      .catch(() => {
        update({ status: "failed" });
      });
    return () => {
      isActive = false;
    };
  }, [attempt]);

  const retry = () => {
    setState({ status: "loading" });
    setAttempt((count) => count + 1);
  };
  return { state, retry };
}
