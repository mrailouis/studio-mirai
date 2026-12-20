import { join } from "node:path";
import { service } from "./service";
const port = process.parentPort;
const call = service(
  process.argv[2],
  (job) => port.postMessage({ job }),
  false,
  join(__dirname, "u2netp.onnx"),
);
port.on("message", async ({ data: { id, input, folder } }) =>
  port.postMessage({ id, state: await call(input, folder) }),
);
