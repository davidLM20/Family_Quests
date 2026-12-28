import { describe, expect, it } from "vitest";
import {
  BASE_COMPANIONS,
  COMPANION_SLUGS,
  canChangeCompanion,
  companionListResponseSchema,
  companionSlugSchema,
  equipCompanionInputSchema,
  equipCompanionResponseSchema,
  getNextCompanionChangeAt,
  getWeekStartUtc,
  SPRITE_ANIMATION_STATES,
  spriteAnimationStateSchema,
  spriteManifestSchema,
} from "./companion.js";
import { DEFAULT_COMPANION_BONUS_RATE } from "./points-engine.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const EMBERWOLF_ID = "44444444-4444-4444-8444-444444444441";
const MOSSOWL_ID = "44444444-4444-4444-8444-444444444442";

describe("companion contracts", () => {
  it("define los 3 compañeros base con slugs y afinidades únicas y bono del 20%", () => {
    expect(BASE_COMPANIONS).toHaveLength(3);
    expect(new Set(BASE_COMPANIONS.map((c) => c.slug))).toEqual(
      new Set(COMPANION_SLUGS),
    );
    expect(new Set(BASE_COMPANIONS.map((c) => c.affinityCategory))).toEqual(
      new Set(["Cocina", "Limpieza", "Compras"]),
    );
    for (const companion of BASE_COMPANIONS) {
      expect(companion.bonusRate).toBe(DEFAULT_COMPANION_BONUS_RATE);
    }
  });

  it("valida slugs, estados de animación y manifiesto de sprites", () => {
    expect(companionSlugSchema.parse("emberwolf")).toBe("emberwolf");
    expect(() => companionSlugSchema.parse("unknown")).toThrow();

    expect(SPRITE_ANIMATION_STATES).toEqual(["idle", "celebrate"]);
    expect(spriteAnimationStateSchema.parse("celebrate")).toBe("celebrate");
    expect(() => spriteAnimationStateSchema.parse("walk")).toThrow();

    const validManifest = spriteManifestSchema.parse({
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
    });
    expect(validManifest.sprites).toHaveLength(1);

    expect(() =>
      spriteManifestSchema.parse({
        sprites: [],
      }),
    ).toThrow();

    expect(() =>
      spriteManifestSchema.parse({
        sprites: [
          {
            id: "emberwolf",
            name: "Lobo de brasas",
            src: "/sprites/emberwolf.png",
            frameWidth: 0,
            frameHeight: 128,
            frames: 4,
            fps: 5,
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      spriteManifestSchema.parse({
        sprites: [
          {
            id: "emberwolf",
            name: "Lobo de brasas",
            src: "/sprites/emberwolf.png",
            frameWidth: 128,
            frameHeight: 128,
            frames: 4,
            fps: 0,
          },
        ],
      }),
    ).toThrow();
  });

  it("valida schemas de API de compañeros y rechaza UUIDs inválidos", () => {
    const companion = {
      id: EMBERWOLF_ID,
      slug: "emberwolf",
      name: "Lobo de brasas",
      affinityCategory: "Cocina",
      bonusRate: 0.2,
    };

    expect(
      companionListResponseSchema.parse({ companions: [companion] }).companions,
    ).toHaveLength(1);

    expect(
      equipCompanionInputSchema.parse({ companionId: EMBERWOLF_ID }),
    ).toEqual({ companionId: EMBERWOLF_ID });
    expect(() =>
      equipCompanionInputSchema.parse({ companionId: "not-a-uuid" }),
    ).toThrow();

    const equipResponse = equipCompanionResponseSchema.parse({
      member: {
        id: MEMBER_ID,
        householdId: HOUSEHOLD_ID,
        userId: USER_ID,
        displayName: "Ana",
        companionId: EMBERWOLF_ID,
        companionChangedAt: "2026-01-14T15:00:00.000Z",
        xp: 0,
        coins: 0,
        companion,
      },
      companion,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    });
    expect(equipResponse.nextChangeAllowedAt).toBe("2026-01-19T00:00:00.000Z");
  });
});

describe("regla semanal de cambio de compañero (lunes-domingo UTC)", () => {
  it("calcula inicio de semana UTC y próximo lunes correctamente incluso en domingo", () => {
    // 2026-01-14 es miércoles; inicio de semana: lunes 2026-01-12
    expect(getWeekStartUtc("2026-01-14T18:30:00.000Z").toISOString()).toBe(
      "2026-01-12T00:00:00.000Z",
    );
    // 2026-01-18 es domingo 23:59:59.999Z; sigue perteneciendo a la semana del 2026-01-12
    expect(getWeekStartUtc("2026-01-18T23:59:59.999Z").toISOString()).toBe(
      "2026-01-12T00:00:00.000Z",
    );
    expect(
      getNextCompanionChangeAt("2026-01-18T23:59:59.999Z").toISOString(),
    ).toBe("2026-01-19T00:00:00.000Z");
    // 2026-01-19 es lunes 00:00:00.000Z; próximo cambio el lunes siguiente 2026-01-26
    expect(
      getNextCompanionChangeAt("2026-01-19T00:00:00.000Z").toISOString(),
    ).toBe("2026-01-26T00:00:00.000Z");
  });

  it("permite primer equipamiento cuando no hay historial previo", () => {
    const result = canChangeCompanion({
      currentCompanionId: null,
      targetCompanionId: EMBERWOLF_ID,
      companionChangedAt: null,
      now: "2026-01-14T10:00:00.000Z",
    });

    expect(result).toEqual({
      allowed: true,
      isSameCompanion: false,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    });
  });

  it("permite re-equipar el mismo compañero de forma idempotente", () => {
    const result = canChangeCompanion({
      currentCompanionId: EMBERWOLF_ID,
      targetCompanionId: EMBERWOLF_ID,
      companionChangedAt: "2026-01-14T10:00:00.000Z",
      now: "2026-01-16T10:00:00.000Z",
    });

    expect(result).toEqual({
      allowed: true,
      isSameCompanion: true,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    });
  });

  it("bloquea cambiar a otro compañero en la misma semana hasta el domingo 23:59:59.999Z", () => {
    const result = canChangeCompanion({
      currentCompanionId: EMBERWOLF_ID,
      targetCompanionId: MOSSOWL_ID,
      companionChangedAt: "2026-01-14T10:00:00.000Z",
      now: "2026-01-18T23:59:59.999Z",
    });

    expect(result).toEqual({
      allowed: false,
      isSameCompanion: false,
      nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
    });
  });

  it("habilita el cambio exactamente el lunes 00:00:00.000Z siguiente", () => {
    const result = canChangeCompanion({
      currentCompanionId: EMBERWOLF_ID,
      targetCompanionId: MOSSOWL_ID,
      companionChangedAt: "2026-01-14T10:00:00.000Z",
      now: "2026-01-19T00:00:00.000Z",
    });

    expect(result).toEqual({
      allowed: true,
      isSameCompanion: false,
      nextChangeAllowedAt: "2026-01-26T00:00:00.000Z",
    });
  });
});
