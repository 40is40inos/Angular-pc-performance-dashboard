// Copies the fixtures into public/demo so the demo mode can fetch them (Angular only serves assets inside web/).
import { cpSync, mkdirSync, readdirSync } from "node:fs";

const from = new URL("../../fixtures/", import.meta.url);
const to = new URL("../public/demo/", import.meta.url);
mkdirSync(to, { recursive: true });
for (const name of readdirSync(from)) {
  if (/^(lhm-sample.*\.json|presentmon-sample.*\.csv)$/.test(name)) {
    cpSync(new URL(name, from), new URL(name, to));
  }
}
