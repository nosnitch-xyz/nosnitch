import { Button, Column, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import { Panel } from "../Panel.tsx";
import { CopyField } from "./CopyField.tsx";
import { forgetCashOut } from "./cash-out.ts";
import { SUPPORT_URL } from "./texts.ts";

/** A cash-out that an older version of this page saved. ZEC may be on its way, so it stays. */
export function Unreadable({ saved }: Readonly<{ saved: string }>) {
  const [depositAddress] = /\bt1\w{33}\b/.exec(saved) ?? [];
  return (
    <Panel aria-label="Your cash-out">
      <Column gap="12" role="status">
        <Heading as="h2" textVariant="display-strong-xs">
          We can’t read the cash-out saved in this browser
        </Heading>
        <Text>
          If you sent ZEC for it, 1Click still swaps it or sends it back. Look at your BNB Chain
          address and at your refund address first. If nothing arrives within an hour, ask 1Click’s
          support. Don’t send more ZEC to the old deposit address.
        </Text>
      </Column>
      {depositAddress && (
        <CopyField id="deposit" label="Old deposit address, for support" value={depositAddress} />
      )}
      <SmartLink href={SUPPORT_URL}>1Click’s support on Telegram</SmartLink>
      <Row>
        <Button variant="secondary" onClick={forgetCashOut}>
          Forget it and start a new cash-out
        </Button>
      </Row>
    </Panel>
  );
}
