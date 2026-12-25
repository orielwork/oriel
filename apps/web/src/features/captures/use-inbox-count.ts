import { useCaptures } from "./use-captures";

// The sidebar reads the same cache entry the Inbox list paginates, so counting every loaded page
// made the badge report how much had been browsed rather than how much is waiting: pressing Load
// more moved it while nothing about the inbox had changed. Only the first page is counted, and
// anything past it is the "+".
export function useInboxCount(): string | undefined {
  const first = useCaptures("inbox").data?.pages[0];
  if (first === undefined) {
    return undefined;
  }

  const count = first.captures.length;
  return count === 0 ? undefined : `${count}${first.next_cursor === null ? "" : "+"}`;
}
