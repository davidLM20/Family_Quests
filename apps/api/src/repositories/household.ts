import { randomBytes, randomUUID } from "node:crypto";
import type {
  Household,
  HouseholdDetailResponse,
  Member,
} from "@family-quests/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { households, members } from "../db/schema.js";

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

const INVITE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const INVITE_CODE_LENGTH = 8;

export function generateInviteCode(): string {
  const bytes = randomBytes(INVITE_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    const byte = bytes[i] ?? 0;
    code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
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

function mapMember(row: typeof members.$inferSelect): Member {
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
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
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
        .select()
        .from(members)
        .where(eq(members.householdId, household.id));

      return {
        household: mapHousehold(household),
        members: householdMembers.map(mapMember),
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
        if (isPgUniqueViolation(error)) {
          throw new AlreadyInHouseholdError();
        }
        throw error;
      }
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
        if (isPgUniqueViolation(error)) {
          throw new AlreadyInHouseholdError();
        }
        throw error;
      }

      const householdMembers = await db
        .select()
        .from(members)
        .where(eq(members.householdId, household.id));

      return {
        household: mapHousehold(household),
        members: householdMembers.map(mapMember),
      };
    },
  };
}

export function createInMemoryHouseholdRepository(): HouseholdRepository {
  const householdStore = new Map<string, Household>();
  const memberList: Member[] = [];

  const getDetailByHouseholdId = (
    householdId: string,
  ): HouseholdDetailResponse | null => {
    const household = householdStore.get(householdId);
    if (!household) {
      return null;
    }

    return {
      household,
      members: memberList.filter((m) => m.householdId === householdId),
    };
  };

  return {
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
      };

      householdStore.set(household.id, household);
      memberList.push(member);

      return {
        household,
        members: [member],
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
      };

      memberList.push(member);

      return {
        household,
        members: memberList.filter((m) => m.householdId === household.id),
      };
    },
  };
}
