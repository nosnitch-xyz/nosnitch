import "@once-ui-system/core/css/styles.css";
import "@once-ui-system/core/css/tokens.css";
import "./theme.css";

import { IconProvider, LayoutProvider, ThemeProvider } from "@once-ui-system/core";
import { type ComponentType, lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { SnitchCheck } from "./check/SnitchCheck.tsx";
import { PageFrame } from "./PageFrame.tsx";

interface Page {
  title: string;
  /** Its place in the navigation. A page in testing is named there, but only people with the link get in. */
  nav?: "open" | "testing";
  Content: ComponentType;
}

// The server answers every path with index.html, so a new page only needs a line here. Pages load
// when they are opened. Snitch Check is part of this file, because most visitors start there.
const PAGES: Record<string, Page> = {
  "/": { title: "Snitch Check", nav: "open", Content: SnitchCheck },
  "/invoice": {
    title: "Invoice",
    nav: "testing",
    Content: lazy(() => import("./invoice/NewInvoice.tsx")),
  },
  "/cash-out": {
    title: "Cash out",
    nav: "testing",
    Content: lazy(() => import("./cash-out/CashOut.tsx")),
  },
  "/pay": { title: "Pay an invoice", Content: lazy(() => import("./pay/PayPage.tsx")) },
  "/receipt": { title: "Receipt", Content: lazy(() => import("./receipt/ReceiptPage.tsx")) },
};
const NOT_FOUND: Page = { title: "Page not found", Content: lazy(() => import("./NotFound.tsx")) };

const path = location.pathname;
const { title, Content } = PAGES[path] ?? NOT_FOUND;
document.title = `${title} | NoSnitch`;
const links = Object.entries(PAGES).flatMap(([href, page]) =>
  page.nav ? [{ href, title: page.title, isOpen: page.nav === "open" || href === path }] : [],
);

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <LayoutProvider>
      <ThemeProvider
        theme="dark"
        brand="yellow"
        neutral="custom"
        solidStyle="flat"
        border="conservative"
      >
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
