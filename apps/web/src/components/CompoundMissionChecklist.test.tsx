// @vitest-environment happy-dom

import type { Member, Task } from "@family-quests/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompoundMissionChecklist } from "./CompoundMissionChecklist.js";

const HOUSEHOLD_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ANA_ID = "22222222-2222-4222-8222-222222222221";
const MEMBER_CARLOS_ID = "22222222-2222-4222-8222-222222222222";
const TASK_ID = "33333333-3333-4333-8333-333333333331";
const ITEM_1_ID = "44444444-4444-4444-8444-444444444441";
const ITEM_2_ID = "44444444-4444-4444-8444-444444444442";
const TIMESTAMP = "2026-01-15T12:30:00.000Z";

const MEMBERS: Member[] = [
  {
    id: MEMBER_ANA_ID,
    householdId: HOUSEHOLD_ID,
    userId: "55555555-5555-4555-8555-555555555551",
    displayName: "Ana",
    companionId: null,
    companionChangedAt: null,
    xp: 20,
    coins: 20,
  },
  {
    id: MEMBER_CARLOS_ID,
    householdId: HOUSEHOLD_ID,
    userId: "55555555-5555-4555-8555-555555555552",
    displayName: "Carlos",
    companionId: null,
    companionChangedAt: null,
    xp: 10,
    coins: 10,
  },
];

const COMPOUND_TASK: Task = {
  id: TASK_ID,
  householdId: HOUSEHOLD_ID,
  title: "Hacer mercado",
  category: "Compras",
  type: "compound",
  basePoints: 40,
  status: "active",
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
  items: [
    {
      id: ITEM_1_ID,
      taskId: TASK_ID,
      label: "Leche",
      completedBy: MEMBER_ANA_ID,
      completedAt: TIMESTAMP,
      createdAt: TIMESTAMP,
    },
    {
      id: ITEM_2_ID,
      taskId: TASK_ID,
      label: "Huevos",
      completedBy: null,
      completedAt: null,
      createdAt: TIMESTAMP,
    },
  ],
};

afterEach(() => {
  cleanup();
});

describe("CompoundMissionChecklist", () => {
  it("expande el checklist, muestra progreso, autor de ítems tachados, permite tachar/desmarcar y añadir ítems respetando accesibilidad", () => {
    const onAddItem = vi.fn();
    const onToggleItem = vi.fn();

    const { container } = render(
      <CompoundMissionChecklist
        task={COMPOUND_TASK}
        members={MEMBERS}
        onAddItem={onAddItem}
        onToggleItem={onToggleItem}
      />,
    );

    const progressBar = screen.getByRole("progressbar");
    expect(progressBar.getAttribute("aria-valuenow")).toBe("50");

    const toggleHeader = screen.getByRole("button", {
      name: /Hacer mercado/i,
    });
    expect(toggleHeader.getAttribute("aria-expanded")).toBe("false");

    // Expandir checklist
    fireEvent.click(toggleHeader);
    expect(toggleHeader.getAttribute("aria-expanded")).toBe("true");

    // Ítem completado muestra aria-pressed="true" y nombre de Ana
    const lecheBtn = screen.getByRole("button", { name: /Leche/i });
    expect(lecheBtn.getAttribute("aria-pressed")).toBe("true");
    expect(lecheBtn.textContent).toContain("Ana");

    // Ítem pendiente muestra aria-pressed="false"
    const huevosBtn = screen.getByRole("button", { name: /Huevos/i });
    expect(huevosBtn.getAttribute("aria-pressed")).toBe("false");

    // Desmarcar Leche y marcar Huevos
    fireEvent.click(lecheBtn);
    expect(onToggleItem).toHaveBeenCalledWith(
      COMPOUND_TASK,
      COMPOUND_TASK.items?.[0],
      false,
    );

    fireEvent.click(huevosBtn);
    expect(onToggleItem).toHaveBeenCalledWith(
      COMPOUND_TASK,
      COMPOUND_TASK.items?.[1],
      true,
    );

    // Añadir nuevo ítem
    const input = screen.getByLabelText("Nuevo ítem para Hacer mercado");
    fireEvent.change(input, { target: { value: "  Pan integral  " } });
    fireEvent.click(screen.getByRole("button", { name: "+ Añadir" }));
    expect(onAddItem).toHaveBeenCalledWith(TASK_ID, "Pan integral");

    // Accesibilidad y diseño: sin botones anidados, sin div/progressbar dentro de button y sin shadow-lg/shadow-xl
    expect(container.querySelector("button button")).toBeNull();
    expect(container.querySelector("button div")).toBeNull();
    expect(container.querySelector('button [role="progressbar"]')).toBeNull();
    expect(container.innerHTML).not.toContain("shadow-lg");
    expect(container.innerHTML).not.toContain("shadow-xl");
  });

  it("deshabilita ítems pendientes en pendingItemIds para evitar toggles con UUID temporal", () => {
    const onToggleItem = vi.fn();

    render(
      <CompoundMissionChecklist
        task={COMPOUND_TASK}
        members={MEMBERS}
        defaultExpanded
        pendingItemIds={new Set([ITEM_2_ID])}
        onAddItem={vi.fn()}
        onToggleItem={onToggleItem}
      />,
    );

    const pendingBtn = screen.getByRole("button", { name: /Huevos/i });
    expect((pendingBtn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(pendingBtn);
    expect(onToggleItem).not.toHaveBeenCalled();
  });
});
