import { useMemo, useSyncExternalStore } from "react";
import { PageIntro } from "../PageIntro.tsx";
import { CashOutForm } from "./CashOutForm.tsx";
import { CashOutProgress } from "./CashOutProgress.tsx";
import { getSaved, readCashOut, subscribeToSaved } from "./cash-out.ts";
import { Unreadable } from "./Unreadable.tsx";

export default function CashOut() {
  const saved = useSyncExternalStore(subscribeToSaved, getSaved);
  const cashOut = useMemo(() => readCashOut(saved), [saved]);
  return (
    <>
      <PageIntro title="Turn shielded ZEC into USDT.">
        Send ZEC from your own wallet. The exchange service 1Click swaps it, and USDT arrives at a
        BNB Chain address you choose.
      </PageIntro>
      {cashOut && <CashOutProgress key={cashOut.quote.depositAddress} cashOut={cashOut} />}
      {saved !== null && !cashOut && <Unreadable saved={saved} />}
      {saved === null && <CashOutForm />}
    </>
  );
}
