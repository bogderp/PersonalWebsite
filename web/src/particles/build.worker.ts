import { loadFormation } from "./registry";
import type { FormationId } from "./ids";
import type { BuildCtx } from "./types";

export interface BuildRequest {
  rid: number;
  id: FormationId;
  n: number;
  ctx: BuildCtx;
}
export type BuildReply =
  | { rid: number; pos: Float32Array; aux: Float32Array }
  | { rid: number; error: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BuildRequest>) => void) | null;
  postMessage(m: BuildReply, transfer?: Transferable[]): void;
};

scope.onmessage = async ({ data: { rid, id, n, ctx } }) => {
  try {
    const { def } = await loadFormation(id);
    const f = def.build(n, ctx);
    scope.postMessage({ rid, pos: f.pos, aux: f.aux }, [f.pos.buffer, f.aux.buffer]);
  } catch (e) {
    scope.postMessage({ rid, error: String(e) });
  }
};
