import { Column, Row, SmartLink, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { Exposed } from "./Evidence.tsx";

interface PageFrameProps {
  path: string;
  links: { href: string; title: string }[];
  children: ReactNode;
}

/** The wordmark, navigation, and content width that all pages share. */
export function PageFrame({ path, links, children }: Readonly<PageFrameProps>) {
  return (
    <Column background="page" fillWidth minHeight="100vh" horizontal="center" padding="24">
      <Column maxWidth="s" fillWidth gap="40" paddingBottom="80">
        <Row as="header" fillWidth wrap horizontal="between" vertical="center" gap="16">
          <SmartLink href="/" unstyled>
            <Text textVariant="heading-strong-m" onBackground="neutral-strong">
              No<Exposed>Snitch</Exposed>
            </Text>
          </SmartLink>
          {links.length > 1 && (
            <Row as="nav" aria-label="Pages" wrap gap="16">
              {links.map(({ href, title }) => (
                <SmartLink
                  key={href}
                  href={href}
                  selected={href === path}
                  aria-current={href === path ? "page" : undefined}
                >
                  {title}
                </SmartLink>
              ))}
            </Row>
          )}
        </Row>
        <Column as="main" fillWidth gap="40">
          {children}
        </Column>
      </Column>
    </Column>
  );
}
