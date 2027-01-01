// Serve Vosk's Emscripten worker separately. Its generated bindings use Function,
// so isolate that code in a worker instead of enabling eval in the UI.
import fs from "node:fs";
const path = "node_modules/vosk-browser/dist/vosk.js";
const raw = fs.readFileSync(path, "utf8");
const match = raw.match(
  /var WorkerFactory = createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'[^;]*;/,
);
if (!match)
  throw Error("Unexpected Vosk worker format. Install locked dependencies.");
fs.writeFileSync("public/nimoo-worker.js", Buffer.from(match[1], "base64"));
fs.writeFileSync(
  "public/nimoo-voice.js",
  raw.replace(
    match[0],
    "function WorkerFactory(){return new Worker('/nimoo-worker.js')}",
  ),
);
export default {};
