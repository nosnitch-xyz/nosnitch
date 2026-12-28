import { Redacted } from "../Evidence.tsx";
import { formatZec } from "../format.ts";
import type { Swap } from "../lib/one-click/index.ts";
import { Fact, Facts, Sheet } from "../Sheet.tsx";

/** Null stands for what is not known yet. */
interface Terms {
  amount: Swap["amount"] | null;
  recipient: string | null;
  refundTo: string | null;
  youGet: string;
}

/** What the user agrees to, to compare with the wallet, and what everyone else can read about it. */
export function CashOutSheets({ amount, recipient, refundTo, youGet }: Readonly<Terms>) {
  const send = amount ? formatZec(amount) : "Not set yet";
  return (
    <>
      <Sheet title="Your cash-out">
        <Facts>
          <Fact label="You send">{send}</Fact>
          <Fact label="You get">{youGet}</Fact>
          <Fact label="USDT goes to" isLong={recipient !== null}>
            {recipient ?? "Your BNB Chain address"}
          </Fact>
          <Fact label="If it fails, ZEC goes to" isLong={refundTo !== null}>
            {refundTo ?? "Your refund address"}
          </Fact>
        </Facts>
      </Sheet>
      <Sheet tone="copy" title="What anyone can read about it">
        <Facts>
          <Fact label="Amount">{amount ? send : "All of it"}</Fact>
          <Fact label="Paid to">your BNB Chain address</Fact>
          <Fact label="Refunds to">your refund address</Fact>
          <Fact label="Where the ZEC came from">
            <Redacted label="not public" />
          </Fact>
        </Facts>
        <span>
          1Click’s explorer publishes the first three. The last one stays covered if you send from a
          shielded balance.
        </span>
      </Sheet>
    </>
  );
}
