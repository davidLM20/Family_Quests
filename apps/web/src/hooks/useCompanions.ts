import type { Member } from "@family-quests/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { equipCompanion, listCompanions } from "../api/companions.js";

export function companionsQueryKey() {
  return ["companions"] as const;
}

export interface UseCompanionsOptions {
  apiUrl: string;
  accessToken: string;
  enabled?: boolean;
  fetchImpl?: typeof fetch;
  onMemberChange?: (member: Member) => void;
}

export function useCompanions({
  apiUrl,
  accessToken,
  enabled = true,
  fetchImpl = fetch,
  onMemberChange,
}: UseCompanionsOptions) {
  const companionsQuery = useQuery({
    queryKey: companionsQueryKey(),
    queryFn: async ({ signal }) => {
      const response = await listCompanions(
        apiUrl,
        accessToken,
        fetchImpl,
        signal,
      );
      return response.companions;
    },
    enabled,
    staleTime: 5 * 60_000,
  });

  const equipMutation = useMutation({
    mutationFn: (companionId: string) =>
      equipCompanion(apiUrl, accessToken, { companionId }, fetchImpl),
    onSuccess: (response) => {
      onMemberChange?.(response.member);
    },
  });

  return {
    companionsQuery,
    equipMutation,
  };
}
