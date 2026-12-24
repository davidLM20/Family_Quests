import {
  type HealthResponse,
  healthResponseSchema,
} from "@family-quests/shared";

export async function fetchHealth(
  baseUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<HealthResponse> {
  const url = `${baseUrl.replace(/\/+$/, "")}/health`;
  const response = await fetcher(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  const data: unknown = await response.json();
  return healthResponseSchema.parse(data);
}
