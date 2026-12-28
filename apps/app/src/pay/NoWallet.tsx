import { Column, Text } from "@once-ui-system/core";
import { CopyButton } from "../CopyButton.tsx";
import styles from "./no-wallet.module.css";
import { walletApps } from "./wallet-apps.ts";

function OpenInApp() {
  return (
    <Column gap="16">
      <Text>To pay with your phone, open this invoice inside your wallet app.</Text>
      <ol className={styles.steps}>
        <li>
          Copy the invoice link.
          <CopyButton text={location.href} label="Copy invoice link" variant="primary" />
        </li>
        <li>
          Open your wallet.
          <span className={styles.apps}>
            {walletApps(location.origin).map(({ name, href }) => (
              <a key={name} href={href}>
                {name}
              </a>
            ))}
          </span>
        </li>
        <li>Paste the link there.</li>
      </ol>
      <Text onBackground="neutral-medium">
        Another wallet works too, if it has a browser: paste the link into that. We don’t put the
        invoice into the links above, because the wallet companies could read it.
      </Text>
    </Column>
  );
}

/** Says how to get to a wallet from a browser that has none. */
export function NoWallet() {
  if (matchMedia("(pointer: coarse)").matches) return <OpenInApp />;
  return (
    <Column gap="16">
      <Text>
        We found no wallet in this browser. Open this link in the browser that has your wallet
        extension, or on the phone that has your wallet app.
      </Text>
      <CopyButton text={location.href} label="Copy invoice link" />
    </Column>
  );
}
