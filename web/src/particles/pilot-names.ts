// The pilot's "Building names" switch: off by default, remembered for the session.
const KEY = "pilot-names";

export function readNames(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeNames(on: boolean): void {
  try {
    sessionStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* private mode: the choice lasts until the pilot lands */
  }
}

export interface NamesButton {
  el: HTMLButtonElement;
  sync(): void;
  destroy(): void;
}

/** The desktop control; phones get the same switch inside the touch pad. A real button: Tab, Enter and Space work. */
export function mountNamesButton(get: () => boolean, toggle: () => void): NamesButton {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "pilot-names";
  el.textContent = "Building names";
  el.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:60;margin:0;padding:9px 14px;font:600 12px/1 system-ui,sans-serif;letter-spacing:.02em;color:#fff;background:rgba(20,20,24,.72);border:1.5px solid rgba(255,255,255,.55);border-radius:16px;backdrop-filter:blur(6px);cursor:pointer";
  const sync = () => {
    el.setAttribute("aria-pressed", String(get()));
    el.style.background = get() ? "rgba(255,255,255,.9)" : "rgba(20,20,24,.72)";
    el.style.color = get() ? "#111" : "#fff";
  };
  el.addEventListener("click", () => {
    toggle();
    sync();
  });
  sync();
  document.body.append(el);
  return { el, sync, destroy: () => el.remove() };
}
