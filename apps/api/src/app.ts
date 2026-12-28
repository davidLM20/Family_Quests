import { healthResponseSchema } from "@family-quests/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { getDb } from "./db/index.js";
import {
  type AuthVerifier,
  createAuthMiddleware,
  createSupabaseJwtVerifier,
} from "./middleware/auth.js";
import {
  type CompanionRepository,
  createDrizzleCompanionRepository,
} from "./repositories/companion.js";
import {
  createDrizzleHouseholdRepository,
  type HouseholdRepository,
} from "./repositories/household.js";
import {
  createDrizzleTaskRepository,
  type TaskRepository,
} from "./repositories/task.js";
import { createCompanionRoutes } from "./routes/companions.js";
import { createHouseholdRoutes } from "./routes/households.js";
import { createTaskRoutes } from "./routes/tasks.js";

export interface CreateAppOptions {
  authVerifier?: AuthVerifier;
  householdRepo?: HouseholdRepository;
  taskRepo?: TaskRepository;
  companionRepo?: CompanionRepository;
}

export function createApp(options: CreateAppOptions = {}) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN ?? "http://localhost:5173";
  const authVerifier = options.authVerifier ?? createSupabaseJwtVerifier();
  const householdRepo =
    options.householdRepo ?? createDrizzleHouseholdRepository(getDb);
  const taskRepo = options.taskRepo ?? createDrizzleTaskRepository(getDb);
  const companionRepo =
    options.companionRepo ?? createDrizzleCompanionRepository(getDb);

  const app = new Hono();

  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: [allowedOrigin],
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
    }),
  );

  app.get("/health", (c) => {
    const payload = healthResponseSchema.parse({
      status: "ok",
      timestamp: new Date().toISOString(),
    });
    return c.json(payload, 200);
  });

  const authMiddleware = createAuthMiddleware(authVerifier);
  app.use("/households", authMiddleware);
  app.use("/households/*", authMiddleware);
  app.route("/households", createHouseholdRoutes(householdRepo));

  app.use("/tasks", authMiddleware);
  app.use("/tasks/*", authMiddleware);
  app.route("/tasks", createTaskRoutes(taskRepo));

  app.use("/companions", authMiddleware);
  app.use("/companions/*", authMiddleware);
  app.route("/companions", createCompanionRoutes(companionRepo));

  app.onError((_err, c) => {
    return c.json({ error: "Internal Server Error" }, 500);
  });

  return app;
}

export const app = createApp();
