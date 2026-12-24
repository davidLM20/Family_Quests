import { describe, expect, it, vi } from "vitest";
import { fetchHealth } from "./health.js";

describe("fetchHealth", () => {
  it("parsea y retorna el payload válido cuando fetch responde 200", async () => {
    const payload = {
      status: "ok",
      timestamp: "2026-01-15T12:30:00.000Z",
    };
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const result = await fetchHealth("http://localhost:3001/", mockFetch);

    expect(mockFetch).toHaveBeenCalledWith("http://localhost:3001/health", {
      headers: { Accept: "application/json" },
    });
    expect(result).toEqual(payload);
  });

  it("lanza error si la respuesta HTTP no es ok", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 503 }));

    await expect(
      fetchHealth("http://localhost:3001", mockFetch),
    ).rejects.toThrow("Health check failed with status 503");
  });

  it("lanza error si el JSON incumple healthResponseSchema", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: "degraded", timestamp: "bad" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      fetchHealth("http://localhost:3001", mockFetch),
    ).rejects.toThrow();
  });
});
