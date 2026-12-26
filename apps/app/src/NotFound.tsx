import { SmartLink } from "@once-ui-system/core";
import { PageIntro } from "./PageIntro.tsx";

export default function NotFound() {
  return (
    <PageIntro title="There is no page here.">
      Check the link, or go to <SmartLink href="/">Snitch Check</SmartLink>.
    </PageIntro>
  );
}
