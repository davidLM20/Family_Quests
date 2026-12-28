// @vitest-environment happy-dom

import type {
  CompanionSummary,
  EquipCompanionResponse,
  Member,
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
import { CompanionsSection } from "./CompanionsSection.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";

const COMPANIONS: CompanionSummary[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "emberwolf",
    name: "Lobo de brasas",
    affinityCategory: "Cocina",
    bonusRate: 0.2,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    slug: "irondrake",
    name: "Dragón de hierro",
    affinityCategory: "Compras",
    bonusRate: 0.2,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    slug: "mossowl",
    name: "Búho de musgo",
    affinityCategory: "Limpieza",
    bonusRate: 0.2,
  },
];

const BASE_MEMBER: Member = {
  id: MEMBER_ID,
  householdId: HOUSEHOLD_ID,
  userId: USER_ID,
  displayName: "Ana",
  companionId: null,
  companionChangedAt: null,
  xp: 0,
  coins: 0,
  companion: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function CompanionsHarness({
  initialMember,
  fetchImpl,
  now,
}: {
  initialMember: Member;
  fetchImpl: typeof fetch;
  now?: () => Date;
}) {
  const [member, setMember] = useState(initialMember);
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <CompanionsSection
        apiUrl="https://api.example.test"
        accessToken="token-123"
        currentMember={member}
        onMemberChange={setMember}
        fetchImpl={fetchImpl}
        now={now}
      />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
});

describe("CompanionsSection", () => {
  it("renderiza los 3 compañeros con sprites pixelados, equipa uno y muestra cooldown semanal", async () => {
    const now = () => new Date("2026-01-14T10:00:00.000Z");
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (
        url.endsWith("/companions") &&
        (!init?.method || init.method === "GET")
      ) {
        return jsonResponse({ companions: COMPANIONS });
      }
      if (url.endsWith("/companions/equip") && init?.method === "PATCH") {
        const companion = COMPANIONS[0] as CompanionSummary;
        const payload: EquipCompanionResponse = {
          member: {
            ...BASE_MEMBER,
            companionId: companion.id,
            companionChangedAt: "2026-01-14T10:00:00.000Z",
            companion,
          },
          companion,
          nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
        };
        return jsonResponse(payload, 200);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <CompanionsHarness
        initialMember={BASE_MEMBER}
        fetchImpl={fetchMock}
        now={now}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Lobo de brasas")).toBeTruthy();
    });
    expect(screen.getByText("Búho de musgo")).toBeTruthy();
    expect(screen.getByText("Dragón de hierro")).toBeTruthy();

    const emberwolfSprite = screen.getByRole("img", { name: "Lobo de brasas" });
    expect(emberwolfSprite.style.imageRendering).toBe("pixelated");

    const equipButtons = screen.getAllByRole("button", { name: "Equipar" });
    expect(equipButtons).toHaveLength(3);
    fireEvent.click(equipButtons[0] as HTMLElement);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Equipado" })).toBeTruthy();
    });
    expect(screen.getByText(/Ya usaste tu cambio semanal/i)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Bloqueado" })).toHaveLength(
      2,
    );
  });

  it("muestra alerta accesible si el servidor responde 409 por cooldown semanal", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/companions")) {
        return jsonResponse({ companions: COMPANIONS });
      }
      if (url.endsWith("/companions/equip") && init?.method === "PATCH") {
        return jsonResponse(
          {
            error: "Companion can only be changed once per week",
            nextChangeAllowedAt: "2026-01-19T00:00:00.000Z",
          },
          409,
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <CompanionsHarness
        initialMember={BASE_MEMBER}
        fetchImpl={fetchMock}
        now={() => new Date("2026-01-14T10:00:00.000Z")}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Equipar" })).toHaveLength(
        3,
      );
    });

    fireEvent.click(
      screen.getAllByRole("button", { name: "Equipar" })[0] as HTMLElement,
    );

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toMatch(
        /Ya cambiaste de compañero esta semana/i,
      );
    });
  });
});
