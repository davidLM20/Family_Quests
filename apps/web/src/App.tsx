import type { HealthResponse } from "@family-quests/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchHealth } from "./health.js";

type ConnectionState =
  | { status: "loading" }
  | { status: "connected"; data: HealthResponse }
  | { status: "error"; message: string };

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";

export function App() {
  const [state, setState] = useState<ConnectionState>({ status: "loading" });

  const checkHealth = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const data = await fetchHealth(API_URL);
      setState({ status: "connected", data });
    } catch {
      setState({
        status: "error",
        message: "No se pudo conectar con la API.",
      });
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  return (
    <main className="min-h-screen bg-[#F7F8FA] px-4 py-12 text-[#1F2937]">
      <section className="mx-auto max-w-md rounded-2xl border-2 border-[#E5E7EB] border-b-4 bg-white p-6">
        <header className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1F2937]">
            Family Quests
          </h1>
          <p className="text-sm text-[#4B5563]">
            Estado de conexión con el servicio
          </p>
        </header>

        <div className="mt-5 space-y-3" aria-live="polite">
          {state.status === "loading" && (
            <p className="inline-block rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
              Cargando...
            </p>
          )}

          {state.status === "connected" && (
            <div className="space-y-2">
              <p className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-[#2E7D00]">
                Conectado
              </p>
              <p className="text-sm text-[#4B5563] tabular-nums">
                Última respuesta: {state.data.timestamp}
              </p>
            </div>
          )}

          {state.status === "error" && (
            <div className="space-y-2">
              <p className="inline-block rounded-full bg-red-100 px-3 py-1 text-sm font-semibold text-red-800">
                Error de conexión
              </p>
              <p className="text-sm text-[#4B5563]">{state.message}</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void checkHealth()}
          className="mt-6 min-h-[44px] w-full cursor-pointer rounded-xl border-2 border-[#46A302] border-b-4 bg-[#58CC02] px-4 py-2.5 text-sm font-bold text-white transition-all active:translate-y-[2px] active:border-b-2 motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          Verificar conexión
        </button>
      </section>
    </main>
  );
}
