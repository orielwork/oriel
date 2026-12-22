import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

export function useWorkspace() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["workspace"],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/workspace");
      if (error) {
        throw new Error(error.detail ?? "Could not load the workspace.");
      }
      return data;
    },
  });
}
