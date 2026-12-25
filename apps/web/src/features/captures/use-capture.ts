import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

// A tombstone is only returned when it is asked for, so the trash has to say so or the record it
// is showing a row for answers 404. The two live under different keys because they are different
// questions about the same id.
export function useCapture(id: string, deleted = false) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["captures", { id, deleted }],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/captures/{id}", {
        params: { path: { id }, ...(deleted ? { query: { deleted: "true" as const } } : {}) },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the capture.");
      }
      return data;
    },
  });
}
