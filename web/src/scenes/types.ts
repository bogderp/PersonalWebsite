import type { gsap } from "gsap";
import type { ScrollTrigger } from "gsap/ScrollTrigger";

export type SceneName = "signal" | "state" | "career" | "agents" | "work" | "title";
export type Mode = "desktop" | "mobile";
export type TriggerKind = "hero" | "pinned" | "inline" | "aside";

export interface SceneContext {
  gsap: typeof gsap;
  mode: Mode;
  wide: boolean;
  scrollTo(y: number): void;
}

export interface Motion {
  timeline: gsap.core.Timeline;
  kind: TriggerKind;
  trigger?: Element;
  pinTarget?: Element;
  length?: number;
  cleanup?: () => void;
}

export interface SceneModule {
  // Awaited before the harness starts, so its cost lands before any scene frame.
  prepare?(): Promise<void>;
  mount(root: HTMLElement, ctx: SceneContext): Motion;
}

export interface MountedScene {
  name: SceneName;
  root: HTMLElement;
  st: ScrollTrigger;
  pinned: boolean;
  pinTarget: Element;
}

export interface ThreadModule {
  mount(scenes: MountedScene[], ctx: SceneContext): { cleanup(): void };
}
