import {
  type CreateHouseholdInput,
  createHouseholdInputSchema,
  type HouseholdDetailResponse,
  householdDetailResponseSchema,
  type JoinHouseholdInput,
  joinHouseholdInputSchema,
} from "@family-quests/shared";

function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // Fallback to HTTP status message
  }
  return `Request failed with status ${response.status}`;
}

export async function getMyHousehold(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<HouseholdDetailResponse | null> {
  const response = await fetchImpl(buildUrl(baseUrl, "/households/me"), {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return householdDetailResponseSchema.parse(data);
}

export async function createHousehold(
  baseUrl: string,
  token: string,
  input: CreateHouseholdInput,
  fetchImpl: typeof fetch = fetch,
): Promise<HouseholdDetailResponse> {
  const payload = createHouseholdInputSchema.parse(input);
  const response = await fetchImpl(buildUrl(baseUrl, "/households"), {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return householdDetailResponseSchema.parse(data);
}

export async function joinHousehold(
  baseUrl: string,
  token: string,
  input: JoinHouseholdInput,
  fetchImpl: typeof fetch = fetch,
): Promise<HouseholdDetailResponse> {
  const payload = joinHouseholdInputSchema.parse(input);
  const response = await fetchImpl(buildUrl(baseUrl, "/households/join"), {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data: unknown = await response.json();
  return householdDetailResponseSchema.parse(data);
}
