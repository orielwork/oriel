import { inboxScreen } from "@/routes/screens";
import type { ItemView } from "./use-items";

export function inboxHref(view: ItemView, id?: string): string {
  const params = new URLSearchParams();
  if (view === "archive") {
    params.set("view", view);
  }
  if (id !== undefined) {
    params.set("item", id);
  }

  const query = params.toString();
  return query === "" ? inboxScreen.path : `${inboxScreen.path}?${query}`;
}
