import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

export function useCapture(id: string) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["captures", { id }],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/captures/{id}", { params: { path: { id } } });
      if (error) {
        throw new Error(error.detail ?? "Could not load the capture.");
      }
      return data;
    },
  });
}
