import {
  createHouseholdInputSchema,
  householdDetailResponseSchema,
  joinHouseholdInputSchema,
} from "@family-quests/shared";
import { Hono } from "hono";
import type { AuthVariables } from "../middleware/auth.js";
import {
  AlreadyInHouseholdError,
  type HouseholdRepository,
  InviteCodeNotFoundError,
} from "../repositories/household.js";

export function createHouseholdRoutes(householdRepo: HouseholdRepository) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.get("/me", async (c) => {
    const userId = c.get("userId");
    const detail = await householdRepo.getByUserId(userId);

    if (!detail) {
      return c.json({ error: "Household not found" }, 404);
    }

    return c.json(householdDetailResponseSchema.parse(detail), 200);
  });

  router.post("/", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = createHouseholdInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid household payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const detail = await householdRepo.createWithMember({
        userId,
        name: parsed.data.name,
        displayName: parsed.data.displayName,
      });

      return c.json(householdDetailResponseSchema.parse(detail), 201);
    } catch (error) {
      if (error instanceof AlreadyInHouseholdError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  });

  router.post("/join", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = joinHouseholdInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid join payload" }, 400);
    }

    const userId = c.get("userId");
    try {
      const detail = await householdRepo.joinByInviteCode({
        userId,
        inviteCode: parsed.data.inviteCode,
        displayName: parsed.data.displayName,
      });

      return c.json(householdDetailResponseSchema.parse(detail), 200);
    } catch (error) {
      if (error instanceof AlreadyInHouseholdError) {
        return c.json({ error: error.message }, 409);
      }
      if (error instanceof InviteCodeNotFoundError) {
        return c.json({ error: error.message }, 404);
      }
      throw error;
    }
  });

  return router;
}
