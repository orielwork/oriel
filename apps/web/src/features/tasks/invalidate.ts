import type { QueryClient } from "@tanstack/react-query";

// The day readout counts the same rows the lists do, so anything that changes a task changes it
// too. Both go through one call, or a mutation added later refreshes the lists and leaves the
// readout showing a number that is no longer true.
// They start together because each waits for its own refetch, and the readout is the slowest and
// the least urgent of the three: in a row, a stalled day read would hold the controls of a task
// whose write has already landed.
export async function invalidateTasks(client: QueryClient, taskId?: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["tasks"] }),
    client.invalidateQueries({ queryKey: ["close"] }),
    ...(taskId === undefined ? [] : [client.invalidateQueries({ queryKey: ["task", taskId] })]),
  ]);
}
