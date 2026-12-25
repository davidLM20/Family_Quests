import { healthResponseSchema } from "@family-quests/shared";
import { describe, expect, it } from "vitest";
import { app } from "./app.js";

const expectedOrigin = process.env.ALLOWED_ORIGIN ?? "http://localhost:5173";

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

  it("responde Access-Control-Allow-Origin igual a ALLOWED_ORIGIN para el origen permitido", async () => {
    const response = await app.request("/health", {
      headers: { Origin: expectedOrigin },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      expectedOrigin,
    );
  });

  it("no habilita Access-Control-Allow-Origin para un origen distinto", async () => {
    const response = await app.request("/health", {
      headers: { Origin: "https://untrusted.example" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("permite preflight CORS con POST y cabeceras Authorization y Content-Type", async () => {
    const response = await app.request("/households", {
      method: "OPTIONS",
      headers: {
        Origin: expectedOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization, Content-Type",
      },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      expectedOrigin,
    );
    expect(response.headers.get("access-control-allow-methods")).toContain(
      "POST",
    );
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "Authorization",
    );
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "Content-Type",
    );
  });

  it("permite preflight CORS con PATCH y DELETE además de GET y POST", async () => {
    const patchPreflight = await app.request(
      "/tasks/11111111-1111-4111-8111-111111111111",
      {
        method: "OPTIONS",
        headers: {
          Origin: expectedOrigin,
          "Access-Control-Request-Method": "PATCH",
          "Access-Control-Request-Headers": "Authorization, Content-Type",
        },
      },
    );

    const deletePreflight = await app.request(
      "/tasks/11111111-1111-4111-8111-111111111111",
      {
        method: "OPTIONS",
        headers: {
          Origin: expectedOrigin,
          "Access-Control-Request-Method": "DELETE",
          "Access-Control-Request-Headers": "Authorization",
        },
      },
    );

    expect(patchPreflight.status).toBe(204);
    expect(
      patchPreflight.headers.get("access-control-allow-methods"),
    ).toContain("GET");
    expect(
      patchPreflight.headers.get("access-control-allow-methods"),
    ).toContain("POST");
    expect(
      patchPreflight.headers.get("access-control-allow-methods"),
    ).toContain("PATCH");
    expect(
      patchPreflight.headers.get("access-control-allow-methods"),
    ).toContain("DELETE");

    expect(deletePreflight.status).toBe(204);
    expect(
      deletePreflight.headers.get("access-control-allow-methods"),
    ).toContain("DELETE");
  });
});
