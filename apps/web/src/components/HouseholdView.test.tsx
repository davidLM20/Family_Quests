// @vitest-environment happy-dom

import type {
  CompanionSummary,
  CompleteTaskResponse,
  EquipCompanionResponse,
  HouseholdDetailResponse,
  SpriteManifest,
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
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../lib/query-client.js";
import { HouseholdView } from "./HouseholdView.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const COMPANION_ID = "44444444-4444-4444-8444-444444444444";
const TASK_ID = "55555555-5555-4555-8555-555555555551";
const SECOND_TASK_ID = "55555555-5555-4555-8555-555555555552";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const SPRITE_MANIFEST: SpriteManifest = {
  sprites: [
    {
      id: "emberwolf",
      name: "Lobo de brasas",
      src: "/sprites/emberwolf.png",
      frameWidth: 128,
      frameHeight: 128,
      frames: 4,
      fps: 5,
    },
    {
      id: "mossowl",
      name: "Búho de musgo",
      src: "/sprites/mossowl.png",
      frameWidth: 128,
      frameHeight: 128,
      frames: 4,
      fps: 4,
    },
    {
      id: "irondrake",
      name: "Dragón de hierro",
      src: "/sprites/irondrake.png",
      frameWidth: 128,
      frameHeight: 128,
      frames: 4,
      fps: 4,
    },
  ],
};

const INITIAL_MEMBER = {
  id: MEMBER_ID,
  householdId: HOUSEHOLD_ID,
  userId: USER_ID,
  displayName: "Ana",
  companionId: COMPANION_ID,
  companionChangedAt: TIMESTAMP,
  xp: 90,
  coins: 40,
  companion: {
    id: COMPANION_ID,
    slug: "chef-fox",
    name: "Zorro Chef",
    affinityCategory: "Cocina" as const,
    bonusRate: 0.2,
  },
};

const INITIAL_DETAIL: HouseholdDetailResponse = {
  household: {
    id: HOUSEHOLD_ID,
    name: "Casa López",
    inviteCode: "ABCD1234",
    createdAt: TIMESTAMP,
  },
  members: [INITIAL_MEMBER],
};

const TASK_COCINA: Task = {
  id: TASK_ID,
  householdId: HOUSEHOLD_ID,
  title: "Lavar platos",
  category: "Cocina",
  type: "simple",
  basePoints: 15,
  status: "active",
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const SECOND_TASK_COCINA: Task = {
  id: SECOND_TASK_ID,
  householdId: HOUSEHOLD_ID,
  title: "Secar ollas",
  category: "Cocina",
  type: "simple",
  basePoints: 10,
  status: "active",
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function StatefulHouseholdHarness({
  fetchImpl,
  initialDetail = INITIAL_DETAIL,
}: {
  fetchImpl: typeof fetch;
  initialDetail?: HouseholdDetailResponse;
}) {
  const [detail, setDetail] = useState(initialDetail);
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <HouseholdView
        apiUrl="https://api.example.test"
        accessToken="token-123"
        detail={detail}
        currentUserId={USER_ID}
        fetchImpl={fetchImpl}
        onBalanceChange={(memberId, balance) => {
          setDetail((prev) => ({
            ...prev,
            members: prev.members.map((member) =>
              member.id === memberId
                ? { ...member, xp: balance.xp, coins: balance.coins }
                : member,
            ),
          }));
        }}
        onMemberChange={(updatedMember) => {
          setDetail((prev) => ({
            ...prev,
            members: prev.members.map((member) =>
              member.id === updatedMember.id ? updatedMember : member,
            ),
          }));
        }}
        onSignOut={vi.fn()}
      />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
});

describe("HouseholdView", () => {
  it("muestra encabezado compacto con nivel/XP/monedas y compañero equipado, y actualiza progreso al completar en 1-tap", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/sprites/sprites.json")) {
        return jsonResponse(SPRITE_MANIFEST);
      }
      if (url.includes("/tasks?") && (!init?.method || init.method === "GET")) {
        return jsonResponse({ tasks: [TASK_COCINA] });
      }
      if (url.endsWith(`/tasks/${TASK_ID}/complete`)) {
        const payload: CompleteTaskResponse = {
          task: TASK_COCINA,
          taskLog: {
            id: "66666666-6666-4666-8666-666666666661",
            taskId: TASK_ID,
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
            ...INITIAL_MEMBER,
            xp: 108,
            coins: 58,
          },
        };
        return jsonResponse(payload, 201);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const { container } = render(
      <StatefulHouseholdHarness fetchImpl={fetchMock} />,
    );

    expect(screen.getByRole("heading", { name: "Casa López" })).toBeTruthy();
    expect(screen.getByText("Nivel 1")).toBeTruthy();
    expect(screen.getByText(/Zorro Chef · Cocina \+20%/i)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tareas de hoy" })).toBeTruthy();

    // El formulario de nueva tarea inicia colapsado
    expect(screen.queryByLabelText("Título de la tarea")).toBeNull();

    const taskButton = await screen.findByRole("button", {
      name: /^Lavar platos/i,
    });
    fireEvent.click(taskButton);

    // 90 XP + 18 XP = 108 XP -> sube a Nivel 2 inmediatamente
    await waitFor(() => {
      expect(screen.getByText("Nivel 2")).toBeTruthy();
      expect(screen.getAllByText("108 XP").length).toBeGreaterThan(0);
      expect(screen.getAllByText("58 monedas").length).toBeGreaterThan(0);
    });

    expect(container.querySelector("button button")).toBeNull();
    expect(container.innerHTML).not.toContain("shadow-lg");
    expect(container.innerHTML).not.toContain("shadow-xl");
  });

  it("inicia en Tareas, equipa Lobo de brasas, consume sprites.json y reinicia celebrate en completados consecutivos en < 1s", async () => {
    const emberwolf: CompanionSummary = {
      id: "00000000-0000-4000-8000-000000000001",
      slug: "emberwolf",
      name: "Lobo de brasas",
      affinityCategory: "Cocina",
      bonusRate: 0.2,
    };
    const memberWithoutCompanion = {
      ...INITIAL_MEMBER,
      companionId: null,
      companionChangedAt: null,
      xp: 0,
      coins: 0,
      companion: null,
    };
    const detailWithoutCompanion: HouseholdDetailResponse = {
      household: INITIAL_DETAIL.household,
      members: [memberWithoutCompanion],
    };

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/sprites/sprites.json")) {
        return jsonResponse(SPRITE_MANIFEST);
      }
      if (url.includes("/tasks?") && (!init?.method || init.method === "GET")) {
        return jsonResponse({ tasks: [TASK_COCINA, SECOND_TASK_COCINA] });
      }
      if (
        url.endsWith("/companions") &&
        (!init?.method || init.method === "GET")
      ) {
        return jsonResponse({ companions: [emberwolf] });
      }
      if (url.endsWith("/companions/equip") && init?.method === "PATCH") {
        const payload: EquipCompanionResponse = {
          member: {
            ...memberWithoutCompanion,
            companionId: emberwolf.id,
            companionChangedAt: TIMESTAMP,
            companion: emberwolf,
          },
          companion: emberwolf,
          nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
        };
        return jsonResponse(payload, 200);
      }
      if (url.endsWith(`/tasks/${TASK_ID}/complete`)) {
        const payload: CompleteTaskResponse = {
          task: TASK_COCINA,
          taskLog: {
            id: "66666666-6666-4666-8666-666666666662",
            taskId: TASK_ID,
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
            ...memberWithoutCompanion,
            companionId: emberwolf.id,
            companionChangedAt: TIMESTAMP,
            companion: emberwolf,
            xp: 18,
            coins: 18,
          },
        };
        return jsonResponse(payload, 201);
      }
      if (url.endsWith(`/tasks/${SECOND_TASK_ID}/complete`)) {
        const payload: CompleteTaskResponse = {
          task: SECOND_TASK_COCINA,
          taskLog: {
            id: "66666666-6666-4666-8666-666666666663",
            taskId: SECOND_TASK_ID,
            memberId: MEMBER_ID,
            pointsEarned: 12,
            coinsEarned: 12,
            completedAt: TIMESTAMP,
          },
          points: {
            basePoints: 10,
            appliedBonusRate: 0.2,
            bonusApplied: true,
            bonusPoints: 2,
            pointsEarned: 12,
            coinsEarned: 12,
          },
          member: {
            ...memberWithoutCompanion,
            companionId: emberwolf.id,
            companionChangedAt: TIMESTAMP,
            companion: emberwolf,
            xp: 30,
            coins: 30,
          },
        };
        return jsonResponse(payload, 201);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const { container } = render(
      <StatefulHouseholdHarness
        fetchImpl={fetchMock}
        initialDetail={detailWithoutCompanion}
      />,
    );

    // Vista inicial es Tareas y no consulta /companions todavía
    expect(screen.getByRole("heading", { name: "Tareas de hoy" })).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).endsWith("/companions"),
      ),
    ).toBe(false);

    // Cambiar a vista secundaria Compañeros y equipar Lobo de brasas
    fireEvent.click(screen.getByRole("button", { name: "Compañeros" }));
    await waitFor(() => {
      expect(screen.getByText("Lobo de brasas")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Equipar" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Equipado" })).toBeTruthy();
    });

    // Volver a Tareas y verificar sprite idle en encabezado con fps del manifiesto
    fireEvent.click(screen.getByRole("button", { name: "Tareas" }));
    await waitFor(() => {
      const headerSprite = screen.getByRole("img", { name: "Lobo de brasas" });
      expect(headerSprite.getAttribute("data-sprite-state")).toBe("idle");
      expect(headerSprite.style.imageRendering).toBe("pixelated");
      expect(headerSprite.style.getPropertyValue("--sprite-fps")).toBe("5");
    });

    // Completar tarea 1 de Cocina en 1-tap -> aplica +20% (18 pts) y activa celebrate
    const firstTaskButton = await screen.findByRole("button", {
      name: /^Lavar platos/i,
    });
    fireEvent.click(firstTaskButton);

    let firstCelebrateNode: HTMLElement | null = null;
    await waitFor(() => {
      expect(screen.getAllByText("18 XP").length).toBeGreaterThan(0);
      const sprite = screen.getByRole("img", { name: "Lobo de brasas" });
      expect(sprite.getAttribute("data-sprite-state")).toBe("celebrate");
      expect(sprite.className).toContain("companion-sprite--celebrate");
      firstCelebrateNode = sprite;
    });

    // Completar tarea 2 consecutiva antes de 1s -> remonta el sprite para reiniciar celebrate
    const secondTaskButton = await screen.findByRole("button", {
      name: /^Secar ollas/i,
    });
    fireEvent.click(secondTaskButton);

    await waitFor(() => {
      expect(screen.getAllByText("30 XP").length).toBeGreaterThan(0);
      const sprite = screen.getByRole("img", { name: "Lobo de brasas" });
      expect(sprite.getAttribute("data-sprite-state")).toBe("celebrate");
      expect(sprite).not.toBe(firstCelebrateNode);
    });

    expect(container.querySelector("button button")).toBeNull();
    expect(container.innerHTML).not.toContain("shadow-lg");
    expect(container.innerHTML).not.toContain("shadow-xl");
  });
});
