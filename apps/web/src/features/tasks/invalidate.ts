import type { QueryClient } from "@tanstack/react-query";

// The day readout counts the same rows the lists do, so anything that changes a task changes it
// too. Both go through one call, or a mutation added later refreshes the lists and leaves the
// readout showing a number that is no longer true.
export async function invalidateTasks(client: QueryClient, taskId?: string): Promise<void> {
  await client.invalidateQueries({ queryKey: ["tasks"] });
  await client.invalidateQueries({ queryKey: ["close"] });
  if (taskId !== undefined) {
    await client.invalidateQueries({ queryKey: ["task", taskId] });
  }
}
