import { VisuallyHidden } from "@once-ui-system/core";
import type { ReactNode } from "react";
import styles from "./evidence.module.css";

/** Marks something anyone can read on the chain. */
export function Exposed({ children }: Readonly<{ children: ReactNode }>) {
  return <mark className={styles.exposed}>{children}</mark>;
}

/** Blacks out something this page chooses not to show. */
export function Redacted({ label }: Readonly<{ label: string }>) {
  return (
    <>
      <span className={styles.redacted} aria-hidden="true" />
      <VisuallyHidden>{label}</VisuallyHidden>
    </>
  );
}
