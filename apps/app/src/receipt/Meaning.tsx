import { Column, Heading, List, ListItem, Text } from "@once-ui-system/core";

/** What a valid receipt does not prove. Part of the page, because an accountant relies on it. */
export function Meaning() {
  return (
    <Column as="section" gap="16" fillWidth>
      <Heading as="h2" textVariant="display-strong-xs">
        What it can’t tell you
      </Heading>
      <Text>
        You know that this USDT was paid for this ZEC address, and that the ZEC arrived. You don’t
        know:
      </Text>
      <List as="ul" gap="8">
        <ListItem>
          Whether the person who sent you this link has anything to do with it. Anyone can make a
          receipt for any payment, because all of its data is public.
        </ListItem>
        <ListItem>
          Who the people are. Wallets have no names. If you got paid, check that the ZEC address is
          yours. If not, ask whose it is.
        </ListItem>
        <ListItem>
          Whether the name, note, and date are true. Compare them with the invoice.
        </ListItem>
        <ListItem>
          Whether another receipt shows the same payment. Two receipts with the same transaction or
          the same Zcash block can be one payment.
        </ListItem>
        <ListItem>
          Whether the public servers are honest. After an hour or two, only one of our two BNB Chain
          servers still has the result of a transaction. For a second opinion, open the transaction
          and the block in the receipt.
        </ListItem>
      </List>
    </Column>
  );
}
