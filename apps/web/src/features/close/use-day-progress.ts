import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

export function useDayProgress() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["close"],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/close");
      if (error) {
        throw new Error(error.detail ?? "Could not load the day.");
      }
      return data;
    },
  });
}
