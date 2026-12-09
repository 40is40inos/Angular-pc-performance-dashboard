import { type Settings, SETTINGS_LIMITS } from "@pc-dash/shared";
import type { FastifyInstance } from "fastify";
import type { SettingsStore } from "./settings-store";

const range = ({ min, max }: { min: number; max: number }) =>
  ({ type: "integer", minimum: min, maximum: max }) as const;

const settingsSchema = {
  type: "object",
  required: [
    "pinnedTiles",
    "thresholds",
    "pollMs",
    "retentionDays",
    "refreshHz",
  ],
  additionalProperties: false,
  properties: {
    pinnedTiles: {
      type: ["array", "null"],
      maxItems: 32,
      items: { type: "string", maxLength: 64 },
    },
    thresholds: {
      type: "object",
      maxProperties: 32,
      additionalProperties: {
        type: "object",
        required: ["warn", "crit"],
        additionalProperties: false,
        properties: { warn: { type: "number" }, crit: { type: "number" } },
      },
    },
    pollMs: range(SETTINGS_LIMITS.pollMs),
    retentionDays: range(SETTINGS_LIMITS.retentionDays),
    refreshHz: range(SETTINGS_LIMITS.refreshHz),
  },
} as const;

/** `apply` pushes saved settings into the running agent (poll interval, retention). */
export function registerSettingsRoutes(
  server: FastifyInstance,
  store: SettingsStore,
  apply: (settings: Settings) => void,
): void {
  server.get("/api/settings", async (): Promise<Settings> => store.get());

  server.put<{ Body: Settings }>(
    "/api/settings",
    { schema: { body: settingsSchema } },
    async (request, reply) => {
      const bad = Object.entries(request.body.thresholds).find(
        ([, t]) => t.warn >= t.crit,
      );
      if (bad) {
        return reply
          .code(400)
          .send({ message: `${bad[0]}: warn must be below crit.` });
      }
      const saved = store.put(request.body);
      apply(saved);
      return saved;
    },
  );
}
