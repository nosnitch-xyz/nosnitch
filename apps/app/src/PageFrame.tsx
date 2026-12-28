import { SmartLink } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { Exposed } from "./Evidence.tsx";
import styles from "./layout.module.css";

interface NavLink {
  href: string;
  title: string;
  /** False for a page in testing, which is named but not linked. */
  isOpen: boolean;
}

interface PageFrameProps {
  path: string;
  links: NavLink[];
  children: ReactNode;
}

function Wordmark() {
  return (
    <a href="/" className={styles.wordmark}>
      No<Exposed>Snitch</Exposed>
    </a>
  );
}

/** The header, content width, and footer that all pages share. */
export function PageFrame({ path, links, children }: Readonly<PageFrameProps>) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Wordmark />
        <nav aria-label="Pages" className={styles.nav}>
          {links.map(({ href, title, isOpen }) =>
            isOpen ? (
              <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
                {title}
              </a>
            ) : (
              <span key={href}>
                {title} <small>in testing</small>
              </span>
            ),
          )}
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
      <footer className={styles.footer}>
        <Wordmark />
        <p>NoSnitch never holds your money. It isn’t affiliated with Zcash, NEAR, or BNB Chain.</p>
        <SmartLink href="https://nosnitch.xyz/#leak">How the leak works</SmartLink>
        <SmartLink href="https://x.com/nosnitchxyz">@nosnitchxyz on X</SmartLink>
      </footer>
    </div>
  );
}

/** Two columns on a wide screen. On a phone, the second one comes below the first. */
export function Columns({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={styles.columns}>{children}</div>;
}

/** One of the two columns. */
export function Stack({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={styles.stack}>{children}</div>;
}
