import { z } from "zod";
import { COMPANION_AFFINITIES, TASK_CATEGORIES } from "./points-engine.js";

export const taskCategorySchema = z.enum(TASK_CATEGORIES);
export const companionAffinitySchema = z.enum(COMPANION_AFFINITIES);

export const calculateTaskPointsInputSchema = z.object({
  basePoints: z.number().int().nonnegative(),
  taskCategory: taskCategorySchema,
  companionAffinity: companionAffinitySchema.nullable().optional(),
  bonusRate: z.number().finite().nonnegative().optional(),
});

export const taskPointsResultSchema = z.object({
  basePoints: z.number().int().nonnegative(),
  appliedBonusRate: z.number().finite().nonnegative(),
  bonusApplied: z.boolean(),
  bonusPoints: z.number().int().nonnegative(),
  pointsEarned: z.number().int().nonnegative(),
  coinsEarned: z.number().int().nonnegative(),
});

export const compoundMissionItemInputSchema = z.object({
  completedBy: z.string().min(1).nullable(),
});

export const compoundMissionProgressInputSchema = z.object({
  basePoints: z.number().int().nonnegative(),
  items: z.array(compoundMissionItemInputSchema),
  closureBonusRate: z.number().finite().nonnegative().optional(),
});

export const compoundMissionPayoutSchema = z.object({
  memberId: z.string().min(1),
  bonusPoints: z.number().int().nonnegative(),
});

export const compoundMissionProgressResultSchema = z.object({
  totalItems: z.number().int().nonnegative(),
  completedItems: z.number().int().nonnegative(),
  percentage: z.number().int().min(0).max(100),
  isCompleted: z.boolean(),
  itemBasePoints: z.number().int().nonnegative(),
  contributorIds: z.array(z.string().min(1)),
  closureBonusTotal: z.number().int().nonnegative(),
  bonusPerContributor: z.number().int().nonnegative(),
  payouts: z.array(compoundMissionPayoutSchema),
});

export const weeklyLeaderboardInputSchema = z.object({
  memberId: z.string().min(1),
  totalPoints: z.number().int().nonnegative(),
  lastLogAt: z.string().datetime({ offset: true }).nullable(),
});

export const rankedLeaderboardEntrySchema = weeklyLeaderboardInputSchema.extend(
  {
    rank: z.number().int().positive(),
  },
);

export const memberProgressSchema = z.object({
  totalXp: z.number().int().nonnegative(),
  level: z.number().int().positive(),
  currentLevelXp: z.number().int().nonnegative(),
  xpForNextLevel: z.number().int().positive(),
  xpToNextLevel: z.number().int().positive(),
  progressPercentage: z.number().int().min(0).max(100),
});
