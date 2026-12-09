import { loadConfig } from "./config";
import { createApp } from "./server";

const config = loadConfig();
const { server, poller } = createApp({ config });

// Last line of defence: log and keep serving instead of crashing.
process.on("unhandledRejection", (err) =>
  server.log.error({ err }, "unhandled rejection"),
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void server.close().then(() => process.exit(0)));
}

try {
  await server.listen({ host: config.host, port: config.port });
  poller.start();
} catch (err) {
  server.log.error({ err }, "failed to start agent");
  process.exit(1);
}
