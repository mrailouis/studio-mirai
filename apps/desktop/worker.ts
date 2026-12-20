import { join } from "node:path";
import { service } from "./service";
const port = process.parentPort;
const call = service(
  process.argv[2],
  (job) => port.postMessage({ job }),
  false,
  // native code (onnxruntime) can't read inside app.asar: use the unpacked copy when packaged
  join(
    __dirname.replace(/app\.asar(?!\.unpacked)/, "app.asar.unpacked"),
    "u2netp.onnx",
  ),
);
port.on("message", async ({ data: { id, input, folder } }) =>
  port.postMessage({ id, state: await call(input, folder) }),
);
