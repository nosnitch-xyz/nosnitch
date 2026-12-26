import { Button, Column, Input, Row, Text } from "@once-ui-system/core";
import { useState } from "react";

interface CopyFieldProps {
  id: string;
  label: string;
  value: string;
}

/** A text to paste somewhere else, exactly as it is. */
export function CopyField({ id, label, value }: Readonly<CopyFieldProps>) {
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Copied.");
    } catch {
      setMessage("Your browser didn’t allow copying. Select the text and copy it yourself.");
    }
  };
  return (
    <Column gap="8" fillWidth>
      <Input
        id={id}
        label={label}
        value={value}
        readOnly
        focusRing
        onFocus={(event) => {
          event.target.select();
        }}
      />
      <Row gap="12" vertical="center" wrap>
        <Button
          size="s"
          variant="secondary"
          aria-label={`Copy ${label}`}
          onClick={() => void copy()}
        >
          Copy
        </Button>
        <Text role="status">{message}</Text>
      </Row>
    </Column>
  );
}
