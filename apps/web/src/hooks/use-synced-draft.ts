import { useState } from "react";

// A field whose record refetches underneath it. A change from the server is adopted only when
// nothing unsaved is in the field, or a refetch would type over the sentence being written; an
// edit made elsewhere still arrives rather than being written back over by the next blur.
export function useSyncedDraft(remote: string): [string, (next: string) => void] {
  const [draft, setDraft] = useState(remote);
  const [seen, setSeen] = useState(remote);

  if (seen !== remote) {
    setSeen(remote);
    if (draft === seen) {
      setDraft(remote);
    }
  }

  return [draft, setDraft];
}
