import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
export type UsageWindow = { usedPercent: number; resetsAt: number | null };
/** Best-effort account quota read; older CLI versions and unsupported accounts return unknown. */
export async function codexUsage(bin: string): Promise<{
  primary: UsageWindow | null;
  secondary: UsageWindow | null;
} | null> {
  if (process.platform === "win32" && /\.cmd$/i.test(bin)) return null;
  return new Promise((resolve) => {
    const child = spawn(bin, ["app-server"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    let settled = false;
    const finish = (
      value: {
        primary: UsageWindow | null;
        secondary: UsageWindow | null;
      } | null,
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 8000);
    child.on("error", () => finish(null));
    child.on("exit", () => finish(null));
    child.stdin.on("error", () => finish(null));
    const send = (v: object) => child.stdin.write(JSON.stringify(v) + "\n");
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.id === 1) {
          if (msg.error) return finish(null);
          send({ method: "initialized", params: {} });
          send({
            id: 2,
            method: "account/rateLimits/read",
            params: { excludeResetCreditDetails: true },
          });
        } else if (msg.id === 2) {
          const r = msg.result?.rateLimits;
          const window = (v: any): UsageWindow | null =>
            v && typeof v.usedPercent === "number"
              ? {
                  usedPercent: v.usedPercent,
                  resetsAt: typeof v.resetsAt === "number" ? v.resetsAt : null,
                }
              : null;
          finish(
            r
              ? { primary: window(r.primary), secondary: window(r.secondary) }
              : null,
          );
        }
      } catch {
        /* Ignore non-protocol output. */
      }
    });
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: {
          name: "studio_mirai",
          title: "Studio Mirai",
          version: "0.2.0",
        },
        capabilities: null,
      },
    });
  });
}
