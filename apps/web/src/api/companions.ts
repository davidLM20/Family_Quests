import {
  type CompanionListResponse,
  companionListResponseSchema,
  type EquipCompanionInput,
  type EquipCompanionResponse,
  equipCompanionInputSchema,
  equipCompanionResponseSchema,
  type SpriteManifest,
  spriteManifestSchema,
} from "@family-quests/shared";

export class EquipCompanionError extends Error {
  readonly status: number;
  readonly nextChangeAllowedAt: string | null;

  constructor(
    message: string,
    status: number,
    nextChangeAllowedAt: string | null = null,
  ) {
    super(message);
    this.name = "EquipCompanionError";
    this.status = status;
    this.nextChangeAllowedAt = nextChangeAllowedAt;
  }
}

function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

async function readErrorPayload(
  response: Response,
): Promise<{ message: string; nextChangeAllowedAt: string | null }> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      const message =
        "error" in body && typeof body.error === "string"
          ? body.error
          : `Request failed with status ${response.status}`;
      const nextChangeAllowedAt =
        "nextChangeAllowedAt" in body &&
        typeof body.nextChangeAllowedAt === "string"
          ? body.nextChangeAllowedAt
          : null;
      return { message, nextChangeAllowedAt };
    }
  } catch {
    // Fallback to HTTP status message
  }
  return {
    message: `Request failed with status ${response.status}`,
    nextChangeAllowedAt: null,
  };
}

export async function getSpriteManifest(
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<SpriteManifest> {
  const init: RequestInit = {
    headers: { Accept: "application/json" },
  };
  if (signal) {
    init.signal = signal;
  }
  const response = await fetchImpl("/sprites/sprites.json", init);
  if (!response.ok) {
    throw new Error(`Failed to load sprite manifest (${response.status})`);
  }
  const data: unknown = await response.json();
  return spriteManifestSchema.parse(data);
}

export async function listCompanions(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<CompanionListResponse> {
  const init: RequestInit = {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  };
  if (signal) {
    init.signal = signal;
  }

  const response = await fetchImpl(buildUrl(baseUrl, "/companions"), init);
  if (!response.ok) {
    const { message } = await readErrorPayload(response);
    throw new Error(message);
  }

  const data: unknown = await response.json();
  return companionListResponseSchema.parse(data);
}

export async function equipCompanion(
  baseUrl: string,
  token: string,
  input: EquipCompanionInput,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<EquipCompanionResponse> {
  const parsedInput = equipCompanionInputSchema.parse(input);
  const init: RequestInit = {
    method: "PATCH",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(parsedInput),
  };
  if (signal) {
    init.signal = signal;
  }

  const response = await fetchImpl(
    buildUrl(baseUrl, "/companions/equip"),
    init,
  );
  if (!response.ok) {
    const { message, nextChangeAllowedAt } = await readErrorPayload(response);
    throw new EquipCompanionError(
      message,
      response.status,
      nextChangeAllowedAt,
    );
  }

  const data: unknown = await response.json();
  return equipCompanionResponseSchema.parse(data);
}
