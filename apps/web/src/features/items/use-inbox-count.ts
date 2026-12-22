import { useItems } from "./use-items";

export function useInboxCount(): string | undefined {
  const { data } = useItems("inbox");
  if (data === undefined) {
    return undefined;
  }

  const count = data.pages.reduce((total, page) => total + page.items.length, 0);
  const more = data.pages[data.pages.length - 1]?.next_cursor !== null;
  return count === 0 ? undefined : `${count}${more ? "+" : ""}`;
}
