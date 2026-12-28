import { Column, Heading, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";

/** The headline and first paragraph at the top of a page. */
export function PageIntro({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <Column gap="16" maxWidth="m">
      <Heading as="h1" textVariant="display-strong-l">
        {title}
      </Heading>
      <Text
        textVariant="body-default-l"
        onBackground="neutral-medium"
        style={{ maxWidth: "52ch", textWrap: "pretty" }}
      >
        {children}
      </Text>
    </Column>
  );
}
