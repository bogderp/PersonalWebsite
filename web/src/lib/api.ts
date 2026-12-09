export interface ApiStatus {
  status: string;
  version: string;
  env: "local" | "dev" | "prod";
  started_at: string;
  uptime_seconds: number;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number) {
    super(`API responded ${status}`);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function getStatus(signal?: AbortSignal): Promise<ApiStatus> {
  const res = await fetch("/api/status", { signal: signal ?? null, headers: { accept: "application/json" } });
  if (!res.ok) throw new ApiError(res.status);
  return (await res.json()) as ApiStatus;
}
