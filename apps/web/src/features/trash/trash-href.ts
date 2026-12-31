import { trashScreen } from "@/routes/screens";

export const TRASH_VIEWS = ["captures", "tasks"] as const;
export type TrashView = (typeof TRASH_VIEWS)[number];

export function toTrashView(value: string | null): TrashView {
  return TRASH_VIEWS.includes(value as TrashView) ? (value as TrashView) : "captures";
}

// One parameter for both kinds, because the view already says which kind an id is: two
// parameters would let a link name a capture while the tasks list is showing.
export function trashHref(view: TrashView, id?: string): string {
  const params = new URLSearchParams();
  if (view !== "captures") {
    params.set("view", view);
  }
  if (id !== undefined) {
    params.set("item", id);
  }

  const query = params.toString();
  return query === "" ? trashScreen.path : `${trashScreen.path}?${query}`;
}
