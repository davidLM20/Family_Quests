import type { HouseholdDetailResponse } from "@family-quests/shared";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { getMyHousehold } from "./api/household.js";
import { AuthForm } from "./components/AuthForm.js";
import { HouseholdOnboarding } from "./components/HouseholdOnboarding.js";
import { HouseholdView } from "./components/HouseholdView.js";
import { supabase } from "./lib/supabase.js";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

type HouseholdState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "empty" }
  | { status: "ready"; data: HouseholdDetailResponse }
  | { status: "error"; message: string };

export function App() {
  const queryClient = useQueryClient();
  const [authReady, setAuthReady] = useState(supabase === null);
  const [session, setSession] = useState<Session | null>(null);
  const [householdState, setHouseholdState] = useState<HouseholdState>({
    status: "idle",
  });

  const accessTokenRef = useRef<string | null>(null);
  accessTokenRef.current = session?.access_token ?? null;

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) {
        return;
      }
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadHousehold = useCallback(async (accessToken: string) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setHouseholdState({ status: "loading" });
    try {
      const detail = await getMyHousehold(
        API_URL,
        accessToken,
        fetch,
        controller.signal,
      );
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (!detail) {
        setHouseholdState({ status: "empty" });
        return;
      }
      setHouseholdState({ status: "ready", data: detail });
    } catch (error) {
      if (
        requestIdRef.current !== requestId ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      setHouseholdState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo cargar tu hogar.",
      });
    }
  }, []);

  const userId = session?.user.id ?? null;

  // Trigger household fetch and reset QueryClient cache whenever the authenticated user changes.
  useEffect(() => {
    queryClient.clear();

    if (!userId) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      requestIdRef.current += 1;
      setHouseholdState({ status: "idle" });
      return;
    }

    const token = accessTokenRef.current;
    if (token) {
      void loadHousehold(token);
    }

    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      requestIdRef.current += 1;
    };
  }, [userId, loadHousehold, queryClient]);

  const handleSignOut = () => {
    queryClient.clear();
    if (!supabase) {
      return;
    }
    void supabase.auth.signOut();
  };

  return (
    <main className="min-h-screen overflow-x-clip bg-[#F7F8FA] px-4 py-8 text-[#1F2937] sm:py-10">
      {!supabase && (
        <section className="mx-auto max-w-md space-y-3 rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2937]">
            Family Quests
          </h1>
          <p className="text-sm text-[#4B5563]">
            Configura{" "}
            <code className="font-mono text-xs">VITE_SUPABASE_URL</code> y{" "}
            <code className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</code> en{" "}
            <code className="font-mono text-xs">apps/web/.env</code> para
            habilitar el inicio de sesión.
          </p>
        </section>
      )}

      {supabase && !authReady && (
        <section
          aria-live="polite"
          className="mx-auto max-w-md rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6"
        >
          <p className="text-sm font-semibold text-[#4B5563]">
            Verificando sesión...
          </p>
        </section>
      )}

      {supabase && authReady && !session && <AuthForm client={supabase} />}

      {supabase && authReady && session && (
        <>
          {(householdState.status === "idle" ||
            householdState.status === "loading") && (
            <section
              aria-live="polite"
              className="mx-auto max-w-md rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6"
            >
              <p className="text-sm font-semibold text-[#4B5563]">
                Cargando tu hogar...
              </p>
            </section>
          )}

          {householdState.status === "empty" && (
            <HouseholdOnboarding
              apiUrl={API_URL}
              accessToken={session.access_token}
              onHouseholdReady={(detail) =>
                setHouseholdState({ status: "ready", data: detail })
              }
              onSignOut={handleSignOut}
            />
          )}

          {householdState.status === "ready" && (
            <HouseholdView
              apiUrl={API_URL}
              accessToken={session.access_token}
              detail={householdState.data}
              currentUserId={session.user.id}
              onBalanceChange={(memberId, balance) =>
                setHouseholdState((prev) => {
                  if (prev.status !== "ready") {
                    return prev;
                  }
                  return {
                    status: "ready",
                    data: {
                      ...prev.data,
                      members: prev.data.members.map((member) =>
                        member.id === memberId
                          ? { ...member, xp: balance.xp, coins: balance.coins }
                          : member,
                      ),
                    },
                  };
                })
              }
              onMemberChange={(updatedMember) =>
                setHouseholdState((prev) => {
                  if (prev.status !== "ready") {
                    return prev;
                  }
                  return {
                    status: "ready",
                    data: {
                      ...prev.data,
                      members: prev.data.members.map((member) =>
                        member.id === updatedMember.id ? updatedMember : member,
                      ),
                    },
                  };
                })
              }
              onSignOut={handleSignOut}
            />
          )}

          {householdState.status === "error" && (
            <section
              aria-live="polite"
              className="mx-auto max-w-md space-y-4 rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6"
            >
              <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-800">
                {householdState.message}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => void loadHousehold(session.access_token)}
                  className="min-h-[44px] flex-1 cursor-pointer rounded-xl border-2 border-[#1E5400] border-b-4 bg-[#2E7D00] px-4 py-3 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="min-h-[44px] cursor-pointer rounded-xl border-2 border-[#E5E7EB] border-b-4 bg-white px-4 py-3 text-sm font-bold text-[#4B5563] transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
                >
                  Salir
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
