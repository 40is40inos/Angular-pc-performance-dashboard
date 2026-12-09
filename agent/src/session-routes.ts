import type {
  FpsSession,
  RecorderStatus,
  StartSessionRequest,
  UpdateSessionRequest,
} from "@pc-dash/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { RecorderError, type SessionRecorder } from "./session-recorder";
import type { SessionStore } from "./session-store";

const idParams = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer", minimum: 1 } },
} as const;

async function fail(reply: FastifyReply, err: unknown) {
  if (err instanceof RecorderError)
    return reply.code(err.status).send({ message: err.message });
  throw err;
}

export function registerSessionRoutes(
  server: FastifyInstance,
  recorder: SessionRecorder,
  sessions: SessionStore,
): void {
  server.get("/api/sessions", async (): Promise<FpsSession[]> =>
    sessions.list(),
  );

  server.get("/api/sessions/current", async (): Promise<RecorderStatus> =>
    recorder.current(),
  );

  server.get<{ Params: { id: number } }>(
    "/api/sessions/:id",
    { schema: { params: idParams } },
    async (request, reply) => {
      const session = sessions.get(request.params.id);
      if (session) return session;
      return reply.code(404).send({ message: "Session not found" });
    },
  );

  server.patch<{ Params: { id: number }; Body: UpdateSessionRequest }>(
    "/api/sessions/:id",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            tag: { type: "string", maxLength: 64 },
            notes: { type: "string", maxLength: 2000 },
          },
        },
      },
    },
    async (request, reply) => {
      const updated = sessions.update(request.params.id, request.body);
      if (updated) return updated;
      return reply.code(404).send({ message: "Session not found" });
    },
  );

  server.post<{ Body: StartSessionRequest }>(
    "/api/sessions/start",
    {
      schema: {
        body: {
          type: "object",
          required: ["process"],
          additionalProperties: false,
          properties: {
            process: { type: "string", minLength: 5, maxLength: 68 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        return await reply.code(201).send(recorder.start(request.body.process));
      } catch (err) {
        return fail(reply, err);
      }
    },
  );

  server.post("/api/sessions/stop", async (_request, reply) => {
    try {
      return recorder.stop();
    } catch (err) {
      return fail(reply, err);
    }
  });
}
