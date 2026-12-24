import { healthResponseSchema } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import { app } from "./app.js";

describe("GET /health", () => {
  it("retorna HTTP 200 con payload válido según healthResponseSchema", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(200);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");

    const body: unknown = await response.json();
    const parsed = healthResponseSchema.safeParse(body);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("ok");
    }
  });
});
