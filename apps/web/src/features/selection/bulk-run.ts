import { toast } from "sonner";

export interface Outcome {
  done: number;
  failed: number;
  reason: string | undefined;
}

// Every write to a workspace waits its turn, so sending a long selection at once only makes its
// rows compete with each other until some of them give up.
const AT_ONCE = 4;

// A selection is one request per row, which is the thing an endpoint would have spared us. So the
// count is settled rather than raced: the ninth of twelve failing must not hide that eight went,
// least of all where nothing comes back.
export async function eachOf(
  ids: string[],
  call: (id: string) => Promise<unknown>,
): Promise<Outcome> {
  const results: PromiseSettledResult<unknown>[] = [];
  for (let from = 0; from < ids.length; from += AT_ONCE) {
    results.push(...(await Promise.allSettled(ids.slice(from, from + AT_ONCE).map(call))));
  }
  const rejected = results.filter((result) => result.status === "rejected");
  const first = rejected[0];
  return {
    done: results.length - rejected.length,
    failed: rejected.length,
    reason:
      first !== undefined && first.status === "rejected" && first.reason instanceof Error
        ? first.reason.message
        : undefined,
  };
}

export function counted(word: string, count: number): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// Undo is offered only where everything went: a partial undo would have to name which rows it
// was putting back, and the toast has no room to answer for that.
export function report(
  outcome: Outcome,
  { word, verb, undo }: { word: string; verb: string; undo?: (() => void) | undefined },
): void {
  if (outcome.done === 0) {
    toast.error(outcome.reason ?? `Nothing was ${verb}.`);
    return;
  }
  if (outcome.failed > 0) {
    toast.warning(`${counted(word, outcome.done)} ${verb}, ${outcome.failed} could not be.`, {
      description: outcome.reason,
    });
    return;
  }
  toast(`${counted(word, outcome.done)} ${verb}.`, {
    ...(undo === undefined ? {} : { action: { label: "Undo", onClick: undo } }),
  });
}
