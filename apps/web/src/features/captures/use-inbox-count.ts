import { useCaptures } from "./use-captures";

// A single digit reads as a state, where two start reading as a quantity and then as arrears. The
// ceiling is a design judgement about what the badge is for, not a figure the research produced, so
// it is changeable on the same grounds it was chosen on.
const CEILING = 9;

// The sidebar reads the same cache entry the Inbox list paginates, so counting every loaded page
// made the badge report how much had been browsed rather than how much is waiting: pressing Load
// more moved it while nothing about the inbox had changed. Only the first page is counted.
export function useInboxCount(): string | undefined {
  const first = useCaptures("inbox").data?.pages[0];
  if (first === undefined) {
    return undefined;
  }

  const count = first.captures.length;
  if (count === 0) {
    return undefined;
  }
  // The cursor is not consulted: the server fills a page to its limit, which is far above the
  // ceiling, so a page holding fewer than the ceiling is the only page. Reading the cursor as
  // overflow would claim "9+" for an inbox the client can see holds two.
  return count > CEILING ? `${CEILING}+` : String(count);
}
