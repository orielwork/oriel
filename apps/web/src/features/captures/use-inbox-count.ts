import { useCaptures } from "./use-captures";

export function useInboxCount(): string | undefined {
  const { data } = useCaptures("inbox");
  if (data === undefined) {
    return undefined;
  }

  const count = data.pages.reduce((total, page) => total + page.captures.length, 0);
  const more = data.pages[data.pages.length - 1]?.next_cursor !== null;
  return count === 0 ? undefined : `${count}${more ? "+" : ""}`;
}
