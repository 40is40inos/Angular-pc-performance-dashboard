// Dev helper: serves the LHM fixture on :8085 with jittered values, so the agent runs without LHM.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

const real = new URL("../../../fixtures/lhm-sample.json", import.meta.url);
const synthetic = new URL(
  "../../../fixtures/lhm-sample.synthetic.json",
  import.meta.url,
);
const template = readFileSync(existsSync(real) ? real : synthetic, "utf8");

const jitter = (json: string) =>
  json.replace(
    /"Value": "(-?\d+),(\d+) ([^"]*)"/g,
    (_, int: string, dec: string, unit: string) => {
      const value = Number(`${int}.${dec}`) * (0.97 + Math.random() * 0.06);
      return `"Value": "${value.toFixed(1).replace(".", ",")} ${unit}"`;
    },
  );

createServer((req, res) => {
  if (req.url !== "/data.json") {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(jitter(template));
}).listen(8085, "127.0.0.1", () =>
  console.log("fake LHM on http://127.0.0.1:8085/data.json"),
);
