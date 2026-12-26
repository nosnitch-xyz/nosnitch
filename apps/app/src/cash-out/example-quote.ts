import { openQuote } from "../lib/one-click/index.ts";

// A binding quote of the live API for 0.5 ZEC, requested once on 26 December 2026 and never paid.
// The BNB Chain address is random, and the refund address is a test vector.
const STORED =
  "ZEC~5uVGp9gkYssxxJZhZdAtm3q4zK9tbvYxupN72uY7uUPGfgZ4fbcSARjPp4MJx2mqf2QbW242fhVsd2uTorqq1J7B~50000000~0x434fccf4855b51a5340e54b592c5fe7cd841a2de~u1pg2aaph7jp8rpf6yhsza25722sg5fcn3vaca6ze27hqjw7jvvhhuxkpcg0ge9xh6drsgdkda8qjq5chpehkcpxf87rnjryjqwymdheptpvnljqqrjqzjwkc2ma6hcq666kgwfytxwac8eyex6ndgr6ezte66706e3vaqrd25dzvzkc69kw0jgywtd0cmq52q5lkw6uh7hyvzjse8ksx~0.5~404.595000000000~402908551137045954000~402.908551137045954~402.613219169063~398879465625675494460~t1J4BJYUtRtS3BNhSniWk9UA5qvV1enLR6C~2026-12-29T19:10:43.228Z~2026-12-29T19:10:43.228Z~460~32000~10007335378345959~2026-12-26T18:40:43.377Z";

const opened = openQuote(STORED);
if (!opened) throw new Error("1Click did not sign the test quote");
export const quote = opened;
