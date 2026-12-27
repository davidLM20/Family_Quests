// @vitest-environment happy-dom

import type {
  CompanionSummary,
  CompleteTaskResponse,
  Member,
  Task,
} from "@family-quests/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../lib/query-client.js";
import { TaskPoolSection } from "./TaskPoolSection.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const COMPANION_ID = "44444444-4444-4444-8444-444444444444";
const TASK_COCINA_ID = "55555555-5555-4555-8555-555555555551";
const TASK_LIMPIEZA_ID = "55555555-5555-4555-8555-555555555552";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const CHEF_FOX: CompanionSummary = {
  id: COMPANION_ID,
  slug: "chef-fox",
  name: "Zorro Chef",
  affinityCategory: "Cocina",
  bonusRate: 0.2,
};

const CURRENT_MEMBER: Member = {
  id: MEMBER_ID,
  householdId: HOUSEHOLD_ID,
  userId: USER_ID,
  displayName: "Ana",
  companionId: COMPANION_ID,
  companionChangedAt: TIMESTAMP,
  xp: 50,
  coins: 25,
  companion: CHEF_FOX,
};

const TASKS: Task[] = [
  {
    id: TASK_COCINA_ID,
    householdId: HOUSEHOLD_ID,
    title: "Lavar platos",
    category: "Cocina",
    type: "simple",
    basePoints: 15,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: TASK_LIMPIEZA_ID,
    householdId: HOUSEHOLD_ID,
    title: "Barrer sala",
    category: "Limpieza",
    type: "simple",
    basePoints: 20,
    status: "active",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
});

describe("TaskPoolSection", () => {
  it("completa una tarea en 1-tap sin modales, actualiza saldo optimistamente y muestra micro-feedback con y sin bono", async () => {
    const onBalanceChange = vi.fn();
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("/tasks?") && (!init?.method || init.method === "GET")) {
        return jsonResponse({ tasks: TASKS });
      }
      if (url.endsWith(`/tasks/${TASK_COCINA_ID}/complete`)) {
        const payload: CompleteTaskResponse = {
          task: TASKS[0] as Task,
          taskLog: {
            id: "66666666-6666-4666-8666-666666666661",
            taskId: TASK_COCINA_ID,
            memberId: MEMBER_ID,
            pointsEarned: 18,
            coinsEarned: 18,
            completedAt: TIMESTAMP,
          },
          points: {
            basePoints: 15,
            appliedBonusRate: 0.2,
            bonusApplied: true,
            bonusPoints: 3,
            pointsEarned: 18,
            coinsEarned: 18,
          },
          member: {
            ...CURRENT_MEMBER,
            xp: 68,
            coins: 43,
          },
        };
        return jsonResponse(payload, 201);
      }
      if (url.endsWith(`/tasks/${TASK_LIMPIEZA_ID}/complete`)) {
        const payload: CompleteTaskResponse = {
          task: TASKS[1] as Task,
          taskLog: {
            id: "66666666-6666-4666-8666-666666666662",
            taskId: TASK_LIMPIEZA_ID,
            memberId: MEMBER_ID,
            pointsEarned: 20,
            coinsEarned: 20,
            completedAt: TIMESTAMP,
          },
          points: {
            basePoints: 20,
            appliedBonusRate: 0,
            bonusApplied: false,
            bonusPoints: 0,
            pointsEarned: 20,
            coinsEarned: 20,
          },
          member: {
            ...CURRENT_MEMBER,
            xp: 88,
            coins: 63,
          },
        };
        return jsonResponse(payload, 201);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const queryClient = createQueryClient();
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <TaskPoolSection
          apiUrl="https://api.example.test"
          accessToken="token-123"
          householdId={HOUSEHOLD_ID}
          currentMember={CURRENT_MEMBER}
          onBalanceChange={onBalanceChange}
          fetchImpl={fetchMock}
        />
      </QueryClientProvider>,
    );

    const initialStatusNode = screen.getByRole("status");
    expect(initialStatusNode.getAttribute("aria-live")).toBe("polite");
    expect(initialStatusNode.textContent).toBe("");

    const cocinaButton = await screen.findByRole("button", {
      name: /^Lavar platos/i,
    });
    fireEvent.click(cocinaButton);

    // No debe abrir ningún modal
    expect(screen.queryByRole("dialog")).toBeNull();

    // Actualización optimista inmediata (+18 con bono +20% de Zorro Chef)
    expect(onBalanceChange).toHaveBeenCalledWith(MEMBER_ID, {
      xp: 68,
      coins: 43,
    });

    // Región aria-live persistente (mismo nodo) sin duplicar el anuncio ni incluir el botón Cerrar
    const status = screen.getByRole("status");
    expect(status).toBe(initialStatusNode);
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toContain("+18 pts");
    expect(status.textContent).toContain("+20% · Zorro Chef");
    expect(status.textContent).not.toContain("Cerrar");
    expect(status.textContent?.match(/\+18 pts/g)).toHaveLength(1);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `https://api.example.test/tasks/${TASK_COCINA_ID}/complete`,
        expect.objectContaining({ method: "POST" }),
      );
    });

    // Completar tarea sin afinidad -> sin bono ni reacción del compañero
    const limpiezaButton = screen.getByRole("button", {
      name: /^Barrer sala/i,
    });
    fireEvent.click(limpiezaButton);

    await waitFor(() => {
      const updatedStatus = screen.getByRole("status");
      expect(updatedStatus).toBe(initialStatusNode);
      expect(updatedStatus.textContent).toContain("+20 pts");
      expect(updatedStatus.textContent).not.toContain("+20% · Zorro Chef");
    });

    // Reglas visuales y de accesibilidad: sin botones anidados ni shadow-lg/shadow-xl
    expect(container.querySelector("button button")).toBeNull();
    expect(container.innerHTML).not.toContain("shadow-lg");
    expect(container.innerHTML).not.toContain("shadow-xl");
  });

  it("no reabre el toast descartado manualmente si POST /tasks/:id/complete resuelve después", async () => {
    let resolveComplete: ((res: Response) => void) | null = null;
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("/tasks?") && (!init?.method || init.method === "GET")) {
        return jsonResponse({ tasks: TASKS });
      }
      if (url.endsWith(`/tasks/${TASK_COCINA_ID}/complete`)) {
        return new Promise<Response>((resolve) => {
          resolveComplete = resolve;
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const queryClient = createQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <TaskPoolSection
          apiUrl="https://api.example.test"
          accessToken="token-123"
          householdId={HOUSEHOLD_ID}
          currentMember={CURRENT_MEMBER}
          onBalanceChange={vi.fn()}
          fetchImpl={fetchMock}
        />
      </QueryClientProvider>,
    );

    const cocinaButton = await screen.findByRole("button", {
      name: /^Lavar platos/i,
    });
    fireEvent.click(cocinaButton);

    const dismissButton = screen.getByRole("button", {
      name: "Cerrar notificación",
    });
    fireEvent.click(dismissButton);

    expect(
      screen.queryByRole("button", { name: "Cerrar notificación" }),
    ).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");

    const payload: CompleteTaskResponse = {
      task: TASKS[0] as Task,
      taskLog: {
        id: "66666666-6666-4666-8666-666666666661",
        taskId: TASK_COCINA_ID,
        memberId: MEMBER_ID,
        pointsEarned: 18,
        coinsEarned: 18,
        completedAt: TIMESTAMP,
      },
      points: {
        basePoints: 15,
        appliedBonusRate: 0.2,
        bonusApplied: true,
        bonusPoints: 3,
        pointsEarned: 18,
        coinsEarned: 18,
      },
      member: {
        ...CURRENT_MEMBER,
        xp: 68,
        coins: 43,
      },
    };
    const completeResolver = resolveComplete as
      | ((res: Response) => void)
      | null;
    completeResolver?.(jsonResponse(payload, 201));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `https://api.example.test/tasks/${TASK_COCINA_ID}/complete`,
        expect.objectContaining({ method: "POST" }),
      );
    });

    // El toast descartado no debe volver a abrirse
    expect(
      screen.queryByRole("button", { name: "Cerrar notificación" }),
    ).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("revierte el saldo y limpia el feedback mostrando alerta accesible cuando POST /tasks/:id/complete falla", async () => {
    const onBalanceChange = vi.fn();
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("/tasks?") && (!init?.method || init.method === "GET")) {
        return jsonResponse({ tasks: TASKS });
      }
      if (url.endsWith(`/tasks/${TASK_COCINA_ID}/complete`)) {
        return jsonResponse({ error: "Error de servidor" }, 500);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const queryClient = createQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <TaskPoolSection
          apiUrl="https://api.example.test"
          accessToken="token-123"
          householdId={HOUSEHOLD_ID}
          currentMember={CURRENT_MEMBER}
          onBalanceChange={onBalanceChange}
          fetchImpl={fetchMock}
        />
      </QueryClientProvider>,
    );

    const cocinaButton = await screen.findByRole("button", {
      name: /^Lavar platos/i,
    });
    fireEvent.click(cocinaButton);

    expect(onBalanceChange).toHaveBeenCalledWith(MEMBER_ID, {
      xp: 68,
      coins: 43,
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Error de servidor");

    // Rollback exacto al saldo inicial
    expect(onBalanceChange).toHaveBeenLastCalledWith(MEMBER_ID, {
      xp: 50,
      coins: 25,
    });

    // Feedback optimista limpiado
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("filtra por categoría con aria-pressed y muestra estado vacío con botón para volver a Todas", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("/tasks?")) {
        return jsonResponse({ tasks: TASKS });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const queryClient = createQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <TaskPoolSection
          apiUrl="https://api.example.test"
          accessToken="token-123"
          householdId={HOUSEHOLD_ID}
          currentMember={CURRENT_MEMBER}
          onBalanceChange={vi.fn()}
          fetchImpl={fetchMock}
        />
      </QueryClientProvider>,
    );

    await screen.findByRole("button", { name: /^Lavar platos/i });

    const todasFilter = screen.getByRole("button", { name: /^Todas/i });
    const cocinaFilter = screen.getByRole("button", { name: /^Cocina/i });
    const comprasFilter = screen.getByRole("button", { name: /^Compras/i });

    expect(todasFilter.getAttribute("aria-pressed")).toBe("true");
    expect(cocinaFilter.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(cocinaFilter);
    expect(cocinaFilter.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^Lavar platos/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Barrer sala/i })).toBeNull();

    fireEvent.click(comprasFilter);
    expect(screen.getByText(/No hay tareas activas en Compras/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(todasFilter.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^Lavar platos/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Barrer sala/i })).toBeTruthy();
  });
});
