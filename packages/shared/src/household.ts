import { z } from "zod";
import { companionAffinitySchema } from "./gamification.js";

export const householdSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  inviteCode: z.string().min(6).max(16),
  createdAt: z.string().datetime(),
});

export const companionSummarySchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1).max(60),
  name: z.string().min(1).max(80),
  affinityCategory: companionAffinitySchema,
  bonusRate: z.number().finite().nonnegative(),
});

export const memberSchema = z.object({
  id: z.string().uuid(),
  householdId: z.string().uuid(),
  userId: z.string().uuid(),
  displayName: z.string().min(1).max(60),
  companionId: z.string().uuid().nullable(),
  companionChangedAt: z.string().datetime().nullable(),
  xp: z.number().int().nonnegative(),
  coins: z.number().int().nonnegative(),
  companion: companionSummarySchema.nullable().optional(),
});

export const createHouseholdInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  displayName: z.string().trim().min(1).max(60),
});

export const joinHouseholdInputSchema = z.object({
  inviteCode: z.string().trim().min(6).max(16),
  displayName: z.string().trim().min(1).max(60),
});

export const householdDetailResponseSchema = z.object({
  household: householdSchema,
  members: z.array(memberSchema),
});

export type Household = z.infer<typeof householdSchema>;
export type CompanionSummary = z.infer<typeof companionSummarySchema>;
export type Member = z.infer<typeof memberSchema>;
export type CreateHouseholdInput = z.infer<typeof createHouseholdInputSchema>;
export type JoinHouseholdInput = z.infer<typeof joinHouseholdInputSchema>;
export type HouseholdDetailResponse = z.infer<
  typeof householdDetailResponseSchema
>;
