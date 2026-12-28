import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BASE_COMPANIONS,
  type EquipCompanionResponse,
  spriteManifestSchema,
} from "@family-quests/shared";
import { describe, expect, it, vi } from "vitest";
import {
  EquipCompanionError,
  equipCompanion,
  getSpriteManifest,
  listCompanions,
} from "./companions.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const EMBERWOLF_ID = "00000000-0000-4000-8000-000000000001";
const TIMESTAMP = "2026-01-14T10:00:00.000Z";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("companions web API client", () => {
  it("valida que public/sprites/sprites.json cumple spriteManifestSchema y cubre BASE_COMPANIONS", () => {
    const manifestPath = resolve(process.cwd(), "public/sprites/sprites.json");
    const raw = JSON.parse(readFileSync(manifestPath, "utf-8")) as unknown;
    const manifest = spriteManifestSchema.parse(raw);

    const manifestIds = new Set(manifest.sprites.map((sprite) => sprite.id));
    for (const companion of BASE_COMPANIONS) {
      expect(manifestIds.has(companion.slug)).toBe(true);
    }
  });

  it("getSpriteManifest consulta /sprites/sprites.json y valida con Zod", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        sprites: [
          {
            id: "emberwolf",
            name: "Lobo de brasas",
            src: "/sprites/emberwolf.png",
            frameWidth: 128,
            frameHeight: 128,
            frames: 4,
            fps: 5,
          },
        ],
      }),
    );

    const manifest = await getSpriteManifest(fetchMock);
    expect(fetchMock).toHaveBeenCalledWith(
      "/sprites/sprites.json",
      expect.objectContaining({
        headers: { Accept: "application/json" },
      }),
    );
    expect(manifest.sprites[0]?.id).toBe("emberwolf");
  });

  it("listCompanions envía Authorization Bearer y parsea la respuesta", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        companions: [
          {
            id: EMBERWOLF_ID,
            slug: "emberwolf",
            name: "Lobo de brasas",
            affinityCategory: "Cocina",
            bonusRate: 0.2,
          },
        ],
      }),
    );

    const result = await listCompanions(
      "https://api.example.test/",
      "jwt-token",
      fetchMock,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.test/companions",
      expect.objectContaining({
        headers: {
          Accept: "application/json",
          Authorization: "Bearer jwt-token",
        },
      }),
    );
    expect(result.companions).toHaveLength(1);
    expect(result.companions[0]?.slug).toBe("emberwolf");
  });

  it("equipCompanion envía PATCH autenticado y conserva nextChangeAllowedAt en EquipCompanionError 409", async () => {
    const companion = {
      id: EMBERWOLF_ID,
      slug: "emberwolf",
      name: "Lobo de brasas",
      affinityCategory: "Cocina" as const,
      bonusRate: 0.2,
    };
    const payload: EquipCompanionResponse = {
      member: {
        id: MEMBER_ID,
        householdId: HOUSEHOLD_ID,
        userId: USER_ID,
        displayName: "Ana",
        companionId: EMBERWOLF_ID,
        companionChangedAt: TIMESTAMP,
        xp: 0,
        coins: 0,
        companion,
      },
      companion,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    };

    const okFetch = vi.fn<typeof fetch>(async () => jsonResponse(payload, 200));
    const equipped = await equipCompanion(
      "https://api.example.test",
      "jwt-token",
      { companionId: EMBERWOLF_ID },
      okFetch,
    );
    expect(okFetch).toHaveBeenCalledWith(
      "https://api.example.test/companions/equip",
      expect.objectContaining({
        method: "PATCH",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer jwt-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ companionId: EMBERWOLF_ID }),
      }),
    );
    expect(equipped.companion.id).toBe(EMBERWOLF_ID);

    const conflictFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          error: "Companion can only be changed once per week",
          nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
        },
        409,
      ),
    );

    await expect(
      equipCompanion(
        "https://api.example.test",
        "jwt-token",
        { companionId: EMBERWOLF_ID },
        conflictFetch,
      ),
    ).rejects.toMatchObject({
      name: "EquipCompanionError",
      status: 409,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    });

    try {
      await equipCompanion(
        "https://api.example.test",
        "jwt-token",
        { companionId: EMBERWOLF_ID },
        conflictFetch,
      );
    } catch (error) {
      expect(error).toBeInstanceOf(EquipCompanionError);
    }
  });
});
