// @vitest-environment happy-dom

import type { SpriteDefinition } from "@family-quests/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CompanionSprite } from "./CompanionSprite.js";

const EMBERWOLF_SPRITE: SpriteDefinition = {
  id: "emberwolf",
  name: "Lobo de brasas",
  src: "/sprites/emberwolf.png",
  frameWidth: 128,
  frameHeight: 128,
  frames: 4,
  fps: 5,
};

afterEach(() => {
  cleanup();
});

describe("CompanionSprite", () => {
  it("aplica image-rendering pixelated, backgroundImage, variables CSS del manifiesto y estado idle accesible", () => {
    render(
      <CompanionSprite
        slug="emberwolf"
        sprite={EMBERWOLF_SPRITE}
        size={72}
        state="idle"
      />,
    );

    const sprite = screen.getByRole("img", { name: "Lobo de brasas" });
    expect(sprite.className).toContain("companion-sprite");
    expect(sprite.className).toContain("companion-sprite--idle");
    expect(sprite.style.imageRendering).toBe("pixelated");
    expect(sprite.style.backgroundImage).toContain("/sprites/emberwolf.png");
    expect(sprite.style.getPropertyValue("--sprite-size")).toBe("72px");
    expect(sprite.style.getPropertyValue("--sprite-frames")).toBe("4");
    expect(sprite.style.getPropertyValue("--sprite-fps")).toBe("5");
  });

  it("soporta estado celebrate y modo decorativo con aria-hidden", () => {
    const { container } = render(
      <CompanionSprite slug="mossowl" size={48} state="celebrate" decorative />,
    );

    const sprite = container.querySelector(
      '[data-companion-slug="mossowl"]',
    ) as HTMLElement | null;
    expect(sprite).not.toBeNull();
    expect(sprite?.getAttribute("aria-hidden")).toBe("true");
    expect(sprite?.getAttribute("role")).toBeNull();
    expect(sprite?.className).toContain("companion-sprite--celebrate");
    expect(sprite?.getAttribute("data-sprite-state")).toBe("celebrate");
    expect(sprite?.style.imageRendering).toBe("pixelated");
    expect(sprite?.style.getPropertyValue("--sprite-fps")).toBe("4");
  });

  it("escapa caracteres especiales del slug en la URL de fallback", () => {
    render(
      <CompanionSprite
        slug='custom"wolf/1'
        name="Lobo raro"
        size={64}
        state="idle"
      />,
    );

    const sprite = screen.getByRole("img", { name: "Lobo raro" });
    expect(sprite.style.backgroundImage).toContain(
      "/sprites/custom%22wolf%2F1.png",
    );
  });
});
