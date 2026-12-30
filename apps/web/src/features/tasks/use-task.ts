import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

// A tombstone is only returned when it is asked for, so the trash has to say so or the record it
// is showing a row for answers 404. The deleted read hangs off the same first two key segments,
// so anything invalidating one task still reaches both.
export function useTask(id: string, deleted = false) {
  const { token } = useAuth();

  return useQuery({
    queryKey: deleted ? (["task", id, "deleted"] as const) : (["task", id] as const),
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/tasks/{id}", {
        params: { path: { id }, ...(deleted ? { query: { deleted: "true" as const } } : {}) },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the task.");
      }
      return data;
    },
  });
}
