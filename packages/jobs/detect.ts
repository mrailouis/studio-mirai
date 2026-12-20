import which from "which";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join, isAbsolute } from "node:path";
import { promisify } from "node:util";
export async function detect(tool: "codex" | "claude", override: string) {
  const bin =
    override.trim() || process.env[tool.toUpperCase() + "_BIN"] || tool;
  const path = [
    process.env.PATH,
    join(homedir(), ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    process.env.APPDATA && join(process.env.APPDATA, "npm"),
  ]
    .filter(Boolean)
    .join(delimiter);
  if (bin !== tool && !isAbsolute(bin)) return {};
  const file = await which(bin, { path, nothrow: true });
  if (!file) return {};
  async function run(args: string[]) {
    const shim = process.platform === "win32" && /\.cmd$/i.test(file!);
    if (shim && /[%!^"&|<>\r\n]/.test(file!)) throw Error();
    const { stdout, stderr } = await promisify(execFile)(
      shim ? "cmd.exe" : file!,
      shim
        ? ["/d", "/s", "/c", '""' + file + '" ' + args.join(" ") + '"']
        : args,
      {
        timeout: 8000,
        windowsHide: true,
        windowsVerbatimArguments: shim,
        env: { ...process.env, PATH: path },
      },
    );
    return (stdout + stderr).trim();
  }
  try {
    const version = (await run(["--version"])).split("\n")[0].slice(0, 100);
    let signedIn: boolean | undefined;
    try {
      signedIn =
        tool === "claude"
          ? JSON.parse(await run(["auth", "status", "--json"])).loggedIn
          : /logged in/i.test(await run(["login", "status"]));
    } catch (e) {
      if (
        /not logged in|"loggedIn":\s*false/i.test(String(e) + (e as any).stdout)
      )
        signedIn = false;
    }
    return { path: file, version, signedIn };
  } catch {
    return { path: file };
  }
}
