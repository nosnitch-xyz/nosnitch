import "@once-ui-system/core/css/styles.css";
import "@once-ui-system/core/css/tokens.css";
import "./fonts.css";

import { parseAddress } from "@nosnitch/zcash";
import {
  Column,
  Feedback,
  Heading,
  IconProvider,
  Input,
  LayoutProvider,
  Text,
  ThemeProvider,
} from "@once-ui-system/core";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

const results = {
  shielded: { tone: "success", title: "Shielded address" },
  transparent: {
    tone: "warning",
    title: "Transparent address",
    description: "Its balance and history are public.",
  },
  unknown: { tone: "danger", title: "Not a Zcash mainnet address" },
} as const;

// Placeholder screen: proves Once UI and the workspaces are wired together. The Snitch Check replaces it.
function App() {
  const [address, setAddress] = useState("");
  return (
    <Column as="main" background="page" fillWidth minHeight="100vh" horizontal="center" padding="l">
      <Column fillWidth maxWidth="s" gap="l" paddingTop="80">
        <Heading as="h1" textVariant="display-strong-s">
          NoSnitch
        </Heading>
        <Text onBackground="neutral-weak">See what your swaps say about you.</Text>
        <Input
          id="address"
          label="Zcash address"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
          }}
          autoComplete="off"
          spellCheck={false}
        />
        <div role="status">
          {address.trim() && <Feedback {...results[parseAddress(address)?.kind ?? "unknown"]} />}
        </div>
      </Column>
    </Column>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <LayoutProvider>
      <ThemeProvider>
        <IconProvider>
          <App />
        </IconProvider>
      </ThemeProvider>
    </LayoutProvider>
  </StrictMode>,
);
