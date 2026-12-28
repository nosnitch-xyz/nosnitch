import { Button, Row, Text } from "@once-ui-system/core";
import { useState } from "react";

type CopyButtonProps = Readonly<{
  text: string;
  label: string;
  variant?: "primary" | "secondary";
}>;

export function CopyButton({ text, label, variant = "secondary" }: CopyButtonProps) {
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied.");
    } catch {
      setMessage("Your browser didn’t allow copying.");
    }
  };
  return (
    <Row gap="12" wrap vertical="center">
      <Button variant={variant} onClick={() => void copy()}>
        {label}
      </Button>
      <Text role="status">{message}</Text>
    </Row>
  );
}
