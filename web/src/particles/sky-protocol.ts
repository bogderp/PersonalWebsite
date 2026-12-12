// Wire format of /api/sky/ws; api/app/sky/protocol.py mirrors it and the two must match.
export const SKY_V = 1;
export const SKY_HZ = 10;
export const SKY_COPIES = 2;
export const SKY_DELAY_MS = 150;
/** Plan metres (e east, n north from State and Madison; h above ground). Pull-back starts `soft` inside the box and above softCeiling. */
export const SKY_BOUNDS = { e: [-2000, 3200], n: [-3600, 2400], soft: 300, softCeiling: 550, ceiling: 650 } as const;
export const SKY_CLOSE = { full: 4001, ipCap: 4002, abuse: 4003, origin: 4004 } as const;
export type PoseTuple = [e: number, n: number, h: number, hdg: number, bank: number, tilt: number];
export type ClientMsg = { t: "pose"; p: PoseTuple } | { t: "land" } | { t: "ping" };
export type PeerTuple = [id: number, e: number, n: number, h: number, hdg: number, bank: number, tilt: number];
export type ServerMsg =
  | { t: "hi"; v: number; id: number; hz: number }
  | { t: "snap"; ts: number; g: number; role: "view" | "pilot"; peers: PeerTuple[] }
  | { t: "crash"; ts: number; ids: [number, number]; at: [e: number, n: number, h: number]; edge: [SkyEdge, SkyEdge] };

/** Hub distance in plan metres that counts as a mid-air collision; checked swept between ticks. */
export const SKY_CRASH_R = 20;
/** Crashed pilots are left out of snapshots this long (ms) while their screens fade and they respawn. */
export const SKY_DOWN_MS = 2500;
/** Respawn edge of the bounds box, paired with `ids` in a crash: each pilot flies in from a different one. */
export type SkyEdge = "n" | "e" | "s" | "w";
