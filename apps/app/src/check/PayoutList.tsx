import type { HistoryPayout } from "@nosnitch/zcash";
import { Column, Row, SmartLink, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { Exposed } from "../Evidence.tsx";
import { formatCount, formatTime, formatZec } from "../format.ts";

const EXPLORER_BLOCK_URL = "https://blockchair.com/zcash/block/";

interface PayoutListProps {
  payouts: HistoryPayout[];
  /** Shown after the amount of every payout. */
  receiver?: ReactNode;
}

export function PayoutList({ payouts, receiver }: Readonly<PayoutListProps>) {
  return (
    <Column as="ul" fillWidth>
      {payouts.map(({ zatoshi, height, time }, i) => (
        <Row
          // Two payouts can share a block and an amount, so the position is part of the key.
          key={`${String(height)}-${String(i)}`}
          as="li"
          fillWidth
          horizontal="between"
          vertical="center"
          gap="16"
          paddingY="12"
          borderTop={i > 0}
          s={{ direction: "column", horizontal: "start", gap: "4" }}
        >
          <Text textVariant="body-strong-m">
            <Exposed>{formatZec(zatoshi)}</Exposed>
            {receiver}
          </Text>
          <Text textVariant="body-default-s" onBackground="neutral-medium">
            {formatTime(time)} ·{" "}
            <SmartLink href={`${EXPLORER_BLOCK_URL}${String(height)}`}>
              Block {formatCount(height)}
            </SmartLink>
          </Text>
        </Row>
      ))}
    </Column>
  );
}
