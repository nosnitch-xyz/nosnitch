import { SmartLink } from "@once-ui-system/core";
import { Redacted } from "./Evidence.tsx";
import { Columns, Stack } from "./PageFrame.tsx";
import { PageIntro } from "./PageIntro.tsx";
import { Fact, Facts, Sheet } from "./Sheet.tsx";

export default function NotFound() {
  return (
    <Columns>
      <PageIntro title="There is no page here.">
        Check the link, or go to <SmartLink href="/">Snitch Check</SmartLink>.
      </PageIntro>
      <Stack>
        <Sheet title="What we know about it">
          <Facts>
            <Fact label="Address" isLong>
              {location.pathname}
            </Fact>
            <Fact label="What it says">
              <Redacted label="nothing" />
            </Fact>
          </Facts>
        </Sheet>
      </Stack>
    </Columns>
  );
}
