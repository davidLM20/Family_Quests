import type {
  SpriteAnimationState,
  SpriteDefinition,
} from "@family-quests/shared";
import type { CSSProperties } from "react";

function resolveSpriteDefinition(
  slug: string,
  sprite?: SpriteDefinition,
  name?: string,
): { src: string; frames: number; fps: number; label: string } {
  if (sprite) {
    return {
      src: sprite.src,
      frames: sprite.frames,
      fps: sprite.fps,
      label: name ?? sprite.name,
    };
  }

  return {
    src: `/sprites/${encodeURIComponent(slug)}.png`,
    frames: 4,
    fps: 4,
    label: name ?? slug,
  };
}

export interface CompanionSpriteProps {
  slug: string;
  name?: string;
  sprite?: SpriteDefinition;
  state?: SpriteAnimationState;
  size?: number;
  decorative?: boolean;
  className?: string;
}

type SpriteCssStyle = CSSProperties & {
  "--sprite-size": string;
  "--sprite-frames": string;
  "--sprite-fps": string;
};

export function CompanionSprite({
  slug,
  name,
  sprite,
  state = "idle",
  size = 64,
  decorative = false,
  className = "",
}: CompanionSpriteProps) {
  const resolved = resolveSpriteDefinition(slug, sprite, name);

  const style: SpriteCssStyle = {
    backgroundImage: `url("${resolved.src}")`,
    imageRendering: "pixelated",
    "--sprite-size": `${size}px`,
    "--sprite-frames": String(resolved.frames),
    "--sprite-fps": String(resolved.fps),
  };

  const stateClass =
    state === "celebrate"
      ? "companion-sprite--celebrate"
      : "companion-sprite--idle";

  const spriteClassName =
    `companion-sprite ${stateClass} inline-block shrink-0 ${className}`.trim();

  if (decorative) {
    return (
      <span
        aria-hidden="true"
        data-companion-slug={slug}
        data-sprite-state={state}
        className={spriteClassName}
        style={style}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={resolved.label}
      data-companion-slug={slug}
      data-sprite-state={state}
      className={spriteClassName}
      style={style}
    />
  );
}
