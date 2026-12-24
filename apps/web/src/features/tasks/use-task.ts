import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

export function useTask(id: string) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["task", id] as const,
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/tasks/{id}", { params: { path: { id } } });
      if (error) {
        throw new Error(error.detail ?? "Could not load the task.");
      }
      return data;
    },
  });
}
