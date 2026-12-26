import { addressKind } from "@nosnitch/zcash";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

const messages = {
  shielded: "Shielded address.",
  transparent: "Transparent address: its balance and history are public.",
  unknown: "Not a Zcash mainnet address.",
};

// Placeholder screen: proves the workspaces are wired together. The Snitch Check replaces it.
function App() {
  const [address, setAddress] = useState("");
  return (
    <main>
      <h1>NoSnitch</h1>
      <p>See what your swaps say about you.</p>
      <label htmlFor="address">Zcash address</label>
      <br />
      <input
        id="address"
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <p role="status">{address.trim() && messages[addressKind(address)]}</p>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
