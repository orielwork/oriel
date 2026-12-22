import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

export function useItem(id: string) {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["items", { id }],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/items/{id}", { params: { path: { id } } });
      if (error) {
        throw new Error(error.detail ?? "Could not load the item.");
      }
      return data;
    },
  });
}
