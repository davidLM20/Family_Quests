import { z } from "zod";
import { companionSummarySchema, memberSchema } from "./household.js";
import {
  type CompanionAffinity,
  DEFAULT_COMPANION_BONUS_RATE,
} from "./points-engine.js";

export const COMPANION_SLUGS = ["emberwolf", "mossowl", "irondrake"] as const;
export const companionSlugSchema = z.enum(COMPANION_SLUGS);
export type CompanionSlug = z.infer<typeof companionSlugSchema>;

export interface BaseCompanionDefinition {
  readonly slug: CompanionSlug;
  readonly name: string;
  readonly affinityCategory: CompanionAffinity;
  readonly bonusRate: number;
}

export const BASE_COMPANIONS: readonly BaseCompanionDefinition[] = [
  {
    slug: "emberwolf",
    name: "Lobo de brasas",
    affinityCategory: "Cocina",
    bonusRate: DEFAULT_COMPANION_BONUS_RATE,
  },
  {
    slug: "mossowl",
    name: "Búho de musgo",
    affinityCategory: "Limpieza",
    bonusRate: DEFAULT_COMPANION_BONUS_RATE,
  },
  {
    slug: "irondrake",
    name: "Dragón de hierro",
    affinityCategory: "Compras",
    bonusRate: DEFAULT_COMPANION_BONUS_RATE,
  },
] as const;

export const SPRITE_ANIMATION_STATES = ["idle", "celebrate"] as const;
export const spriteAnimationStateSchema = z.enum(SPRITE_ANIMATION_STATES);
export type SpriteAnimationState = z.infer<typeof spriteAnimationStateSchema>;

export const spriteDefinitionSchema = z.object({
  id: companionSlugSchema,
  name: z.string().min(1).max(80),
  src: z.string().min(1),
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  frames: z.number().int().positive(),
  fps: z.number().finite().positive(),
});

export const spriteManifestSchema = z.object({
  sprites: z.array(spriteDefinitionSchema).min(1),
});

export const companionListResponseSchema = z.object({
  companions: z.array(companionSummarySchema),
});

export const equipCompanionInputSchema = z.object({
  companionId: z.string().uuid(),
});

export const equipCompanionResponseSchema = z.object({
  member: memberSchema,
  companion: companionSummarySchema,
  nextChangeAllowedAt: z.string().datetime(),
});

export type SpriteDefinition = z.infer<typeof spriteDefinitionSchema>;
export type SpriteManifest = z.infer<typeof spriteManifestSchema>;
export type CompanionListResponse = z.infer<typeof companionListResponseSchema>;
export type EquipCompanionInput = z.infer<typeof equipCompanionInputSchema>;
export type EquipCompanionResponse = z.infer<
  typeof equipCompanionResponseSchema
>;

function toValidDate(input: Date | string, fieldName: string): Date {
  const date =
    input instanceof Date ? new Date(input.getTime()) : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid ${fieldName}`);
  }
  return date;
}

/**
 * Devuelve el inicio de la semana calendario UTC (lunes 00:00:00.000Z) para una fecha dada.
 */
export function getWeekStartUtc(date: Date | string): Date {
  const parsed = toValidDate(date, "date");
  const daysSinceMonday = (parsed.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate() - daysSinceMonday,
      0,
      0,
      0,
      0,
    ),
  );
}

/**
 * Devuelve el próximo lunes 00:00:00.000Z a partir de la fecha del último cambio de compañero.
 */
export function getNextCompanionChangeAt(changedAt: Date | string): Date {
  const weekStart = getWeekStartUtc(changedAt);
  return new Date(
    Date.UTC(
      weekStart.getUTCFullYear(),
      weekStart.getUTCMonth(),
      weekStart.getUTCDate() + 7,
      0,
      0,
      0,
      0,
    ),
  );
}

export interface CanChangeCompanionInput {
  currentCompanionId: string | null;
  targetCompanionId: string;
  companionChangedAt: Date | string | null;
  now?: Date | string;
}

export interface CanChangeCompanionResult {
  allowed: boolean;
  isSameCompanion: boolean;
  nextChangeAllowedAt: string;
}

export function canChangeCompanion({
  currentCompanionId,
  targetCompanionId,
  companionChangedAt,
  now = new Date(),
}: CanChangeCompanionInput): CanChangeCompanionResult {
  const nowDate = toValidDate(now, "now");

  if (currentCompanionId !== null && currentCompanionId === targetCompanionId) {
    const nextAllowed =
      companionChangedAt !== null
        ? getNextCompanionChangeAt(companionChangedAt)
        : nowDate;
    return {
      allowed: true,
      isSameCompanion: true,
      nextChangeAllowedAt: nextAllowed.toISOString(),
    };
  }

  if (companionChangedAt === null) {
    return {
      allowed: true,
      isSameCompanion: false,
      nextChangeAllowedAt: getNextCompanionChangeAt(nowDate).toISOString(),
    };
  }

  const nextAllowedFromLastChange =
    getNextCompanionChangeAt(companionChangedAt);
  if (nowDate.getTime() < nextAllowedFromLastChange.getTime()) {
    return {
      allowed: false,
      isSameCompanion: false,
      nextChangeAllowedAt: nextAllowedFromLastChange.toISOString(),
    };
  }

  return {
    allowed: true,
    isSameCompanion: false,
    nextChangeAllowedAt: getNextCompanionChangeAt(nowDate).toISOString(),
  };
}
