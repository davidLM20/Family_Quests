import type { Member, SpriteDefinition } from "@family-quests/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  equipCompanion,
  getSpriteManifest,
  listCompanions,
} from "../api/companions.js";

export function companionsQueryKey() {
  return ["companions"] as const;
}

export function spriteManifestQueryKey() {
  return ["sprite-manifest"] as const;
}

export function useSpriteManifest(
  fetchImpl: typeof fetch = fetch,
  enabled = true,
) {
  return useQuery({
    queryKey: spriteManifestQueryKey(),
    queryFn: async ({ signal }) => {
      const manifest = await getSpriteManifest(fetchImpl, signal);
      return Object.fromEntries(
        manifest.sprites.map((sprite) => [sprite.id, sprite]),
      ) as Record<string, SpriteDefinition>;
    },
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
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

  const spriteManifestQuery = useSpriteManifest(fetchImpl, enabled);

  const equipMutation = useMutation({
    mutationFn: (companionId: string) =>
      equipCompanion(apiUrl, accessToken, { companionId }, fetchImpl),
    onSuccess: (response) => {
      onMemberChange?.(response.member);
    },
  });

  return {
    companionsQuery,
    spritesBySlug: spriteManifestQuery.data ?? {},
    equipMutation,
  };
}
