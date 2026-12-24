import { describe, expect, it } from "vitest";
import { healthResponseSchema } from "./health.js";

describe("healthResponseSchema", () => {
  it("acepta un payload válido con status ok y timestamp ISO-8601", () => {
    const payload = {
      status: "ok",
      timestamp: "2026-01-15T12:30:00.000Z",
    };

    const result = healthResponseSchema.safeParse(payload);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(payload);
    }
  });

  it("rechaza payloads con status distinto de ok", () => {
    const result = healthResponseSchema.safeParse({
      status: "error",
      timestamp: "2026-01-15T12:30:00.000Z",
    });

    expect(result.success).toBe(false);
  });

  it("rechaza payloads con timestamp inválido o faltante", () => {
    const invalidTimestamp = healthResponseSchema.safeParse({
      status: "ok",
      timestamp: "not-a-date",
    });
    const missingTimestamp = healthResponseSchema.safeParse({
      status: "ok",
    });

    expect(invalidTimestamp.success).toBe(false);
    expect(missingTimestamp.success).toBe(false);
  });
});
