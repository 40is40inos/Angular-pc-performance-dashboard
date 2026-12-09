import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import type {
  FpsSession,
  StartSessionRequest,
  UpdateSessionRequest,
} from "@pc-dash/shared";
import { firstValueFrom } from "rxjs";

/** Session commands. Reads use `httpResource` in the pages; writes are one-shot requests here. */
@Injectable({ providedIn: "root" })
export class SessionsApi {
  private readonly http = inject(HttpClient);

  start(process: string): Promise<FpsSession> {
    const body: StartSessionRequest = { process };
    return firstValueFrom(
      this.http.post<FpsSession>("/api/sessions/start", body),
    );
  }

  stop(): Promise<FpsSession | null> {
    return firstValueFrom(
      this.http.post<FpsSession | null>("/api/sessions/stop", {}),
    );
  }

  update(id: number, patch: UpdateSessionRequest): Promise<FpsSession> {
    return firstValueFrom(
      this.http.patch<FpsSession>(`/api/sessions/${id}`, patch),
    );
  }
}

/** The agent's `{ message }` error body, or a generic fallback. */
export function errorMessage(err: unknown): string {
  const body = (err as { error?: { message?: unknown } } | null)?.error;
  return typeof body?.message === "string"
    ? body.message
    : "The agent did not answer. Is it running?";
}
