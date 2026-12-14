// The pilot's building-names switch (N, or the touch pad button): off by default, remembered for the session.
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
