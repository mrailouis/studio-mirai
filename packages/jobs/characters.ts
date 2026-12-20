import { join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { sheetPrompt } from "../core/scaffold.ts";
import type { Runner, Task } from "./runner.ts";
import { render } from "./codex.ts";
// Codex character reference sheets: turnaround + expressions, kept as reference only.
export class Characters {
  constructor(private root: string) {}
  file(character: string, sheet: string) {
    if (
      !/^[A-Za-z0-9-]{1,40}$/.test(character) ||
      !/^[0-9a-f-]{36}$/i.test(sheet)
    )
      throw Error("Invalid sheet");
    return join(this.root, character, sheet + ".png");
  }
  async preview(character: string, sheet: string) {
    const bytes = await sharp(this.file(character, sheet))
      .resize({ width: 1400, withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
    return "data:image/webp;base64," + bytes.toString("base64");
  }
  async draw(
    c: {
      id: string;
      name: string;
      look: string;
      silhouette?: string;
      age?: string;
      height?: string;
    },
    style: string,
    runner: Runner,
    bin: string,
    apply: (sheet: string) => Promise<void>,
    draw: typeof render = render,
  ) {
    if (!c.look.trim()) throw Error("Describe how the character looks first");
    await runner.enqueue({
      kind: "name",
      label: "sheet|" + c.id,
      request: { type: "characterSheet", character: c.id },
      run: async (task: Task) => {
        await task.report(5);
        await draw(task, bin, sheetPrompt(c, style), []);
        task.signal.throwIfAborted();
        const sheet = crypto.randomUUID();
        await mkdir(join(this.root, c.id), { recursive: true });
        await writeFile(
          this.file(c.id, sheet),
          await sharp(await readFile(join(task.dir, "out", "image.png")))
            .png()
            .toBuffer(),
          { flag: "wx" },
        );
        await apply(sheet);
      },
    });
  }
}
