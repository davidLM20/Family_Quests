import { healthResponseSchema } from "@family-quests/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

const allowedOrigin = process.env.ALLOWED_ORIGIN ?? "http://localhost:5173";

export const app = new Hono();

app.use("*", secureHeaders());
app.use(
  "*",
  cors({
    origin: [allowedOrigin],
    allowMethods: ["GET", "OPTIONS"],
  }),
);

app.get("/health", (c) => {
  const payload = healthResponseSchema.parse({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
  return c.json(payload, 200);
});

app.onError((_err, c) => {
  return c.json({ error: "Internal Server Error" }, 500);
});
