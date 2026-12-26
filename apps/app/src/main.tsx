import "@once-ui-system/core/css/styles.css";
import "@once-ui-system/core/css/tokens.css";
import "./fonts.css";

import { IconProvider, LayoutProvider, ThemeProvider } from "@once-ui-system/core";
import { type ComponentType, lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { SnitchCheck } from "./check/SnitchCheck.tsx";
import { PageFrame } from "./PageFrame.tsx";

interface Page {
  title: string;
  /** Adds the page to the navigation. */
  nav?: boolean;
  Content: ComponentType;
}

// The server answers every path with index.html, so a new page only needs a line here. Pages load
// when they are opened. Snitch Check is part of this file, because most visitors start there.
const PAGES: Record<string, Page> = {
  "/": { title: "Snitch Check", nav: true, Content: SnitchCheck },
  "/cash-out": { title: "Cash out", Content: lazy(() => import("./cash-out/CashOut.tsx")) },
  "/invoice": { title: "New invoice", Content: lazy(() => import("./invoice/NewInvoice.tsx")) },
  "/pay": { title: "Pay an invoice", Content: lazy(() => import("./pay/PayPage.tsx")) },
  "/receipt": { title: "Receipt", Content: lazy(() => import("./receipt/ReceiptPage.tsx")) },
};
const NOT_FOUND: Page = { title: "Page not found", Content: lazy(() => import("./NotFound.tsx")) };

const path = location.pathname;
const { title, Content } = PAGES[path] ?? NOT_FOUND;
document.title = `${title} | NoSnitch`;
const links = Object.entries(PAGES)
  .filter(([, page]) => page.nav)
  .map(([href, page]) => ({ href, title: page.title }));

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <LayoutProvider>
      <ThemeProvider brand="yellow" neutral="sand" border="conservative">
        <IconProvider>
          <PageFrame path={path} links={links}>
            <Suspense>
              <Content />
            </Suspense>
          </PageFrame>
        </IconProvider>
      </ThemeProvider>
    </LayoutProvider>
  </StrictMode>,
);
