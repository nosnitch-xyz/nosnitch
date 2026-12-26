import "@once-ui-system/core/css/styles.css";
import "@once-ui-system/core/css/tokens.css";
import "./fonts.css";

import { IconProvider, LayoutProvider, ThemeProvider } from "@once-ui-system/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SnitchCheck } from "./check/SnitchCheck.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <LayoutProvider>
      <ThemeProvider brand="yellow" neutral="sand" border="conservative">
        <IconProvider>
          <SnitchCheck />
        </IconProvider>
      </ThemeProvider>
    </LayoutProvider>
  </StrictMode>,
);
