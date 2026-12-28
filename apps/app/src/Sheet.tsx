import { type ReactNode, useId } from "react";
import styles from "./sheet.module.css";

type SheetProps = Readonly<{
  title: ReactNode;
  /** White paper was given to someone. A yellow copy shows what anyone can read. */
  tone?: "paper" | "copy";
  children: ReactNode;
}>;

/** A piece of paper on the dark page. It always uses the light theme. */
export function Sheet({ title, tone = "paper", children }: SheetProps) {
  const id = useId();
  return (
    <section
      data-theme="light"
      className={[styles.sheet, styles[tone]].join(" ")}
      aria-labelledby={id}
    >
      <h2 id={id} className={styles.title}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A list of facts, each with a name. */
export function Facts({ children }: Readonly<{ children: ReactNode }>) {
  return <dl className={styles.facts}>{children}</dl>;
}

type FactProps = Readonly<{
  label: string;
  /** Puts the value on its own lines, for addresses and other long codes. */
  isLong?: boolean;
  children: ReactNode;
}>;

export function Fact({ label, isLong = false, children }: FactProps) {
  return (
    <div className={isLong ? styles.long : styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
