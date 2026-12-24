import { createMiddleware } from "hono/factory";
import { jwtVerify } from "jose";

export type AuthVerifier = (
  token: string,
) => Promise<{ userId: string } | null>;

export type AuthVariables = {
  userId: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSupabaseJwtVerifier(secret?: string): AuthVerifier {
  return async (token: string) => {
    const jwtSecret = secret ?? process.env.SUPABASE_JWT_SECRET;
    if (!jwtSecret) {
      return null;
    }

    try {
      const encodedSecret = new TextEncoder().encode(jwtSecret);
      const { payload } = await jwtVerify(token, encodedSecret, {
        algorithms: ["HS256"],
        audience: "authenticated",
      });
      if (
        payload.role !== "authenticated" ||
        typeof payload.sub !== "string" ||
        !UUID_REGEX.test(payload.sub)
      ) {
        return null;
      }

      return { userId: payload.sub };
    } catch {
      return null;
    }
  };
}

export function createAuthMiddleware(verifier: AuthVerifier) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const authHeader = c.req.header("Authorization");
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader ?? "");
    const token = match?.[1];

    if (!token) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const verified = await verifier(token);
    if (!verified) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    c.set("userId", verified.userId);
    await next();
  });
}
