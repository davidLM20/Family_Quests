import {
  companionListResponseSchema,
  equipCompanionInputSchema,
  equipCompanionResponseSchema,
} from "@family-quests/shared";
import { Hono } from "hono";
import type { AuthVariables } from "../middleware/auth.js";
import {
  CompanionChangeCooldownError,
  CompanionNotFoundError,
  type CompanionRepository,
} from "../repositories/companion.js";
import { HouseholdMembershipRequiredError } from "../repositories/task.js";

export function createCompanionRoutes(companionRepo: CompanionRepository) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get("/", async (c) => {
    const companions = await companionRepo.listAll();
    return c.json(companionListResponseSchema.parse({ companions }), 200);
  });

  router.patch("/equip", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = equipCompanionInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid companion equip payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const result = await companionRepo.equipForUser(
        userId,
        parsed.data.companionId,
      );
      return c.json(equipCompanionResponseSchema.parse(result), 200);
    } catch (error) {
      if (error instanceof HouseholdMembershipRequiredError) {
        return c.json({ error: error.message }, 403);
      }
      if (error instanceof CompanionNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof CompanionChangeCooldownError) {
        return c.json(
          {
            error: error.message,
            nextChangeAllowedAt: error.nextChangeAllowedAt,
          },
          409,
        );
      }
      throw error;
    }
  });

  return router;
}
