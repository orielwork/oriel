import { useSearchParams } from "react-router";
import { ItemPage, ItemSheet } from "@/features/items/item-detail";
import { ItemList } from "@/features/items/item-list";
import type { ItemView } from "@/features/items/use-items";
import { useMediaQuery } from "@/hooks/use-media-query";
import { DESKTOP_QUERY } from "@/lib/sidebar-preference";

export function InboxRoute() {
  const [searchParams] = useSearchParams();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const view: ItemView = searchParams.get("view") === "archive" ? "archive" : "inbox";
  const selected = searchParams.get("item");

  if (selected !== null && !isDesktop) {
    return <ItemPage id={selected} view={view} />;
  }

  return (
    <>
      <ItemList view={view} selected={selected} />
      {isDesktop ? <ItemSheet id={selected} view={view} /> : null}
    </>
  );
}
