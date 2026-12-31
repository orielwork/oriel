import { inboxScreen } from "@/routes/screens";
import type { CaptureView } from "./use-captures";

export function inboxHref(view: CaptureView, id?: string): string {
  const params = new URLSearchParams();
  if (view !== "inbox") {
    params.set("view", view);
  }
  if (id !== undefined) {
    params.set("capture", id);
  }

  const query = params.toString();
  return query === "" ? inboxScreen.path : `${inboxScreen.path}?${query}`;
}
