import { Column } from "@once-ui-system/core";
import type { ReactNode } from "react";

/** Moves keyboard and screen reader users to the panel when it appears. */
function focus(element: HTMLElement | null) {
  element?.focus();
}

export function Panel({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <Column
      as="section"
      ref={focus}
      tabIndex={-1}
      aria-label={label}
      className="focus-ring"
      background="surface"
      border
      radius="l"
      padding="24"
      gap="24"
      fillWidth
    >
      {children}
    </Column>
  );
}
