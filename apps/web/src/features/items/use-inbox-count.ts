import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/features/auth/auth-provider";

const COUNT_LIMIT = 50;

export function useInboxCount() {
  const { token } = useAuth();

  return useQuery({
    queryKey: ["items", { view: "inbox", limit: COUNT_LIMIT }],
    enabled: token !== null,
    queryFn: async () => {
      const { data, error } = await api.GET("/v1/items", {
        params: { query: { view: "inbox", limit: COUNT_LIMIT } },
      });
      if (error) {
        throw new Error(error.detail ?? "Could not load the inbox.");
      }
      const count = data.items.length;
      const capped = data.next_cursor !== null;
      return { count, capped, label: count > 0 ? `${count}${capped ? "+" : ""}` : undefined };
    },
  });
}
