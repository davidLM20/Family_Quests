import { randomInt, randomUUID } from "node:crypto";
import {
  type CompanionSummary,
  companionSummarySchema,
  type Household,
  type HouseholdDetailResponse,
  type Member,
} from "@family-quests/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { companions, households, members } from "../db/schema.js";

export class AlreadyInHouseholdError extends Error {
  constructor() {
    super("User already belongs to a household");
    this.name = "AlreadyInHouseholdError";
  }
}

export class InviteCodeNotFoundError extends Error {
  constructor() {
    super("Household invite code not found");
    this.name = "InviteCodeNotFoundError";
  }
}

export interface HouseholdRepository {
  getByUserId(userId: string): Promise<HouseholdDetailResponse | null>;
  createWithMember(input: {
    userId: string;
    name: string;
    displayName: string;
  }): Promise<HouseholdDetailResponse>;
  joinByInviteCode(input: {
    userId: string;
    inviteCode: string;
    displayName: string;
  }): Promise<HouseholdDetailResponse>;
}

export interface InMemoryHouseholdRepository extends HouseholdRepository {
  seedCompanion(companion: CompanionSummary): void;
  assignCompanion(userId: string, companionId: string | null): void;
}

const INVITE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const INVITE_CODE_LENGTH = 8;
const MAX_INVITE_CODE_ATTEMPTS = 5;

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    code += INVITE_ALPHABET[randomInt(0, INVITE_ALPHABET.length)];
  }
  return code;
}

function mapHousehold(row: typeof households.$inferSelect): Household {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface CompanionRowLike {
  id: string;
  slug: string;
  name: string;
  affinityCategory: string;
  bonusRate: number;
}

export function mapCompanionSummary(
  row: CompanionRowLike | null | undefined,
): CompanionSummary | null {
  if (!row) {
    return null;
  }
  const parsed = companionSummarySchema.safeParse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    affinityCategory: row.affinityCategory,
    bonusRate: row.bonusRate,
  });
  return parsed.success ? parsed.data : null;
}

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

// Drizzle ORM wraps postgres.js errors in DrizzleQueryError with the driver error in `cause`.
function getPgUniqueViolationConstraint(error: unknown): string | null {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 4 && current !== null && current !== undefined;
    depth += 1
  ) {
    if (typeof current !== "object") {
      return null;
    }

    if ("code" in current && current.code === "23505") {
      if (
        "constraint_name" in current &&
        typeof current.constraint_name === "string"
      ) {
        return current.constraint_name;
      }
      if ("constraint" in current && typeof current.constraint === "string") {
        return current.constraint;
      }
      return "";
    }

    current = "cause" in current ? current.cause : null;
  }

  return null;
}

function isUserIdUniqueConstraint(constraintName: string | null): boolean {
  return Boolean(constraintName?.includes("user_id"));
}

function isInviteCodeUniqueConstraint(constraintName: string | null): boolean {
  return Boolean(constraintName?.includes("invite_code"));
}

export function createDrizzleHouseholdRepository(
  getDbInstance: () => Database,
): HouseholdRepository {
  return {
    async getByUserId(userId) {
      const db = getDbInstance();
      const [member] = await db
        .select()
        .from(members)
        .where(eq(members.userId, userId))
        .limit(1);

      if (!member) {
        return null;
      }

      const [household] = await db
        .select()
        .from(households)
        .where(eq(households.id, member.householdId))
        .limit(1);

      if (!household) {
        return null;
      }

      const householdMembers = await db
        .select({
          member: members,
          companion: companions,
        })
        .from(members)
        .leftJoin(companions, eq(members.companionId, companions.id))
        .where(eq(members.householdId, household.id));

      return {
        household: mapHousehold(household),
        members: householdMembers.map((row) =>
          mapMember(row.member, mapCompanionSummary(row.companion)),
        ),
      };
    },

    async createWithMember({ userId, name, displayName }) {
      const db = getDbInstance();
      const existing = await db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        throw new AlreadyInHouseholdError();
      }

      for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
        try {
          return await db.transaction(async (tx) => {
            const [createdHousehold] = await tx
              .insert(households)
              .values({
                name,
                inviteCode: generateInviteCode(),
              })
              .returning();

            if (!createdHousehold) {
              throw new Error("Failed to create household");
            }

            const [createdMember] = await tx
              .insert(members)
              .values({
                householdId: createdHousehold.id,
                userId,
                displayName,
              })
              .returning();

            if (!createdMember) {
              throw new Error("Failed to create household member");
            }

            return {
              household: mapHousehold(createdHousehold),
              members: [mapMember(createdMember)],
            };
          });
        } catch (error) {
          const constraint = getPgUniqueViolationConstraint(error);
          if (isUserIdUniqueConstraint(constraint)) {
            throw new AlreadyInHouseholdError();
          }
          if (
            isInviteCodeUniqueConstraint(constraint) &&
            attempt < MAX_INVITE_CODE_ATTEMPTS - 1
          ) {
            continue;
          }
          throw error;
        }
      }

      throw new Error("Failed to generate unique invite code");
    },

    async joinByInviteCode({ userId, inviteCode, displayName }) {
      const db = getDbInstance();
      const normalizedCode = inviteCode.trim().toUpperCase();

      const existing = await db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        throw new AlreadyInHouseholdError();
      }

      const [household] = await db
        .select()
        .from(households)
        .where(eq(households.inviteCode, normalizedCode))
        .limit(1);

      if (!household) {
        throw new InviteCodeNotFoundError();
      }

      try {
        await db.insert(members).values({
          householdId: household.id,
          userId,
          displayName,
        });
      } catch (error) {
        if (isUserIdUniqueConstraint(getPgUniqueViolationConstraint(error))) {
          throw new AlreadyInHouseholdError();
        }
        throw error;
      }

      const householdMembers = await db
        .select({
          member: members,
          companion: companions,
        })
        .from(members)
        .leftJoin(companions, eq(members.companionId, companions.id))
        .where(eq(members.householdId, household.id));

      return {
        household: mapHousehold(household),
        members: householdMembers.map((row) =>
          mapMember(row.member, mapCompanionSummary(row.companion)),
        ),
      };
    },
  };
}

export function createInMemoryHouseholdRepository(): InMemoryHouseholdRepository {
  const householdStore = new Map<string, Household>();
  const companionStore = new Map<string, CompanionSummary>();
  const memberList: Member[] = [];

  const hydrateMember = (member: Member): Member => ({
    ...member,
    companion: member.companionId
      ? (companionStore.get(member.companionId) ?? null)
      : null,
  });

  const getDetailByHouseholdId = (
    householdId: string,
  ): HouseholdDetailResponse | null => {
    const household = householdStore.get(householdId);
    if (!household) {
      return null;
    }

    return {
      household,
      members: memberList
        .filter((m) => m.householdId === householdId)
        .map(hydrateMember),
    };
  };

  return {
    seedCompanion(companion) {
      companionStore.set(companion.id, { ...companion });
    },

    assignCompanion(userId, companionId) {
      const member = memberList.find((m) => m.userId === userId);
      if (!member) {
        return;
      }
      member.companionId = companionId;
      member.companionChangedAt = companionId ? new Date().toISOString() : null;
    },

    async getByUserId(userId) {
      const member = memberList.find((m) => m.userId === userId);
      if (!member) {
        return null;
      }
      return getDetailByHouseholdId(member.householdId);
    },

    async createWithMember({ userId, name, displayName }) {
      if (memberList.some((m) => m.userId === userId)) {
        throw new AlreadyInHouseholdError();
      }

      let inviteCode = generateInviteCode();
      while (
        Array.from(householdStore.values()).some(
          (h) => h.inviteCode === inviteCode,
        )
      ) {
        inviteCode = generateInviteCode();
      }

      const household: Household = {
        id: randomUUID(),
        name,
        inviteCode,
        createdAt: new Date().toISOString(),
      };

      const member: Member = {
        id: randomUUID(),
        householdId: household.id,
        userId,
        displayName,
        companionId: null,
        companionChangedAt: null,
        xp: 0,
        coins: 0,
        companion: null,
      };

      householdStore.set(household.id, household);
      memberList.push(member);

      return {
        household,
        members: [hydrateMember(member)],
      };
    },

    async joinByInviteCode({ userId, inviteCode, displayName }) {
      if (memberList.some((m) => m.userId === userId)) {
        throw new AlreadyInHouseholdError();
      }

      const normalizedCode = inviteCode.trim().toUpperCase();
      const household = Array.from(householdStore.values()).find(
        (h) => h.inviteCode === normalizedCode,
      );

      if (!household) {
        throw new InviteCodeNotFoundError();
      }

      const member: Member = {
        id: randomUUID(),
        householdId: household.id,
        userId,
        displayName,
        companionId: null,
        companionChangedAt: null,
        xp: 0,
        coins: 0,
        companion: null,
      };

      memberList.push(member);

      return {
        household,
        members: memberList
          .filter((m) => m.householdId === household.id)
          .map(hydrateMember),
      };
    },
  };
}
