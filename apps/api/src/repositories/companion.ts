import {
  BASE_COMPANIONS,
  type CompanionSlug,
  type CompanionSummary,
  canChangeCompanion,
  type EquipCompanionResponse,
  equipCompanionResponseSchema,
  type Member,
} from "@family-quests/shared";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { companions, members } from "../db/schema.js";
import { mapCompanionSummary } from "./household.js";
import { HouseholdMembershipRequiredError } from "./task.js";

export class CompanionNotFoundError extends Error {
  constructor() {
    super("Companion not found");
    this.name = "CompanionNotFoundError";
  }
}

export class CompanionChangeCooldownError extends Error {
  readonly nextChangeAllowedAt: string;

  constructor(nextChangeAllowedAt: string) {
    super("Companion can only be changed once per week");
    this.name = "CompanionChangeCooldownError";
    this.nextChangeAllowedAt = nextChangeAllowedAt;
  }
}

export interface CompanionRepository {
  listAll(): Promise<CompanionSummary[]>;
  equipForUser(
    userId: string,
    companionId: string,
  ): Promise<EquipCompanionResponse>;
}

export interface InMemoryCompanionRepositoryOptions {
  now?: () => Date;
  companions?: ReadonlyArray<CompanionSummary>;
  onMemberUpdated?: (member: Member) => void;
}

export interface InMemoryCompanionRepository extends CompanionRepository {
  seedMember(member: Member): void;
  getMemberByUserId(userId: string): Member | undefined;
}

export const BASE_COMPANION_IDS: Record<CompanionSlug, string> = {
  emberwolf: "00000000-0000-4000-8000-000000000001",
  mossowl: "00000000-0000-4000-8000-000000000002",
  irondrake: "00000000-0000-4000-8000-000000000003",
};

function mapMember(
  row: typeof members.$inferSelect,
  companion: CompanionSummary | null = null,
): Member {
  return {
    id: row.id,
    householdId: row.householdId,
    userId: row.userId,
    displayName: row.displayName,
    companionId: row.companionId,
    companionChangedAt: row.companionChangedAt
      ? row.companionChangedAt.toISOString()
      : null,
    xp: row.xp,
    coins: row.coins,
    companion,
  };
}

export function createDrizzleCompanionRepository(
  getDbInstance: () => Database,
  now: () => Date = () => new Date(),
): CompanionRepository {
  return {
    async listAll() {
      const db = getDbInstance();
      const rows = await db
        .select()
        .from(companions)
        .orderBy(asc(companions.slug));
      return rows
        .map((row) => mapCompanionSummary(row))
        .filter((item): item is CompanionSummary => item !== null);
    },

    async equipForUser(userId, companionId) {
      const db = getDbInstance();

      return db.transaction(async (tx) => {
        // Bloquea la fila del miembro para evitar condiciones de carrera en el cambio semanal.
        const [memberRow] = await tx
          .select()
          .from(members)
          .where(eq(members.userId, userId))
          .for("update");
        if (!memberRow) {
          throw new HouseholdMembershipRequiredError();
        }

        const [companionRow] = await tx
          .select()
          .from(companions)
          .where(eq(companions.id, companionId));
        const targetCompanion = mapCompanionSummary(companionRow);
        if (!targetCompanion) {
          throw new CompanionNotFoundError();
        }

        const currentTime = now();
        const decision = canChangeCompanion({
          currentCompanionId: memberRow.companionId,
          targetCompanionId: targetCompanion.id,
          companionChangedAt: memberRow.companionChangedAt,
          now: currentTime,
        });

        if (!decision.allowed) {
          throw new CompanionChangeCooldownError(decision.nextChangeAllowedAt);
        }

        if (decision.isSameCompanion) {
          return equipCompanionResponseSchema.parse({
            member: mapMember(memberRow, targetCompanion),
            companion: targetCompanion,
            nextChangeAllowedAt: decision.nextChangeAllowedAt,
          });
        }

        const [updatedRow] = await tx
          .update(members)
          .set({
            companionId: targetCompanion.id,
            companionChangedAt: currentTime,
          })
          .where(eq(members.id, memberRow.id))
          .returning();

        if (!updatedRow) {
          throw new HouseholdMembershipRequiredError();
        }

        return equipCompanionResponseSchema.parse({
          member: mapMember(updatedRow, targetCompanion),
          companion: targetCompanion,
          nextChangeAllowedAt: decision.nextChangeAllowedAt,
        });
      });
    },
  };
}

export function createInMemoryCompanionRepository(
  options: InMemoryCompanionRepositoryOptions = {},
): InMemoryCompanionRepository {
  const now = options.now ?? (() => new Date());
  const onMemberUpdated = options.onMemberUpdated;

  const initialCompanions: CompanionSummary[] = options.companions
    ? options.companions.map((companion) => ({ ...companion }))
    : BASE_COMPANIONS.map((companion) => ({
        id: BASE_COMPANION_IDS[companion.slug],
        slug: companion.slug,
        name: companion.name,
        affinityCategory: companion.affinityCategory,
        bonusRate: companion.bonusRate,
      }));

  const companionsById = new Map<string, CompanionSummary>(
    initialCompanions.map((companion) => [companion.id, companion]),
  );
  const membersByUserId = new Map<string, Member>();

  return {
    seedMember(member) {
      membersByUserId.set(member.userId, {
        ...member,
        companion: member.companion ? { ...member.companion } : null,
      });
    },

    getMemberByUserId(userId) {
      const member = membersByUserId.get(userId);
      if (!member) {
        return undefined;
      }
      return {
        ...member,
        companion: member.companion ? { ...member.companion } : null,
      };
    },

    async listAll() {
      return [...companionsById.values()]
        .sort((a, b) => a.slug.localeCompare(b.slug, "en"))
        .map((companion) => ({ ...companion }));
    },

    async equipForUser(userId, companionId) {
      const member = membersByUserId.get(userId);
      if (!member) {
        throw new HouseholdMembershipRequiredError();
      }

      const targetCompanion = companionsById.get(companionId);
      if (!targetCompanion) {
        throw new CompanionNotFoundError();
      }

      const currentTime = now();
      const decision = canChangeCompanion({
        currentCompanionId: member.companionId,
        targetCompanionId: targetCompanion.id,
        companionChangedAt: member.companionChangedAt,
        now: currentTime,
      });

      if (!decision.allowed) {
        throw new CompanionChangeCooldownError(decision.nextChangeAllowedAt);
      }

      if (decision.isSameCompanion) {
        const unchangedMember: Member = {
          ...member,
          companion: { ...targetCompanion },
        };
        return equipCompanionResponseSchema.parse({
          member: unchangedMember,
          companion: { ...targetCompanion },
          nextChangeAllowedAt: decision.nextChangeAllowedAt,
        });
      }

      const updatedMember: Member = {
        ...member,
        companionId: targetCompanion.id,
        companionChangedAt: currentTime.toISOString(),
        companion: { ...targetCompanion },
      };
      membersByUserId.set(userId, updatedMember);
      onMemberUpdated?.({
        ...updatedMember,
        companion: { ...targetCompanion },
      });

      return equipCompanionResponseSchema.parse({
        member: {
          ...updatedMember,
          companion: { ...targetCompanion },
        },
        companion: { ...targetCompanion },
        nextChangeAllowedAt: decision.nextChangeAllowedAt,
      });
    },
  };
}
