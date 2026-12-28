import { Column } from "@once-ui-system/core";
import type { AriaAttributes, ReactNode, Ref } from "react";

/** Moves keyboard and screen reader users to the panel when it appears. */
function focus(element: HTMLElement | null) {
  element?.focus();
}

type PanelProps = Readonly<
  Pick<AriaAttributes, "aria-label" | "aria-labelledby"> & {
    /** For a panel that takes the focus at other times than when it appears. */
    ref?: Ref<HTMLDivElement>;
    children: ReactNode;
  }
>;

/** The part of a page where something happens or needs an answer. */
export function Panel({ ref = focus, children, ...name }: PanelProps) {
  return (
    <Column
      as="section"
      ref={ref}
      tabIndex={-1}
      className="focus-ring"
      background="surface"
      border
      radius="s"
      padding="32"
      gap="24"
      fillWidth
      {...name}
      s={{ padding: "20" }}
    >
      {children}
    </Column>
  );
}
