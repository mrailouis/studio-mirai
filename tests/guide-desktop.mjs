// Guided pre-production end to end, with stand-in CLIs: concept → world → target → sheets → plot → storyboards → board.
import { _electron } from "playwright";
import {
  mkdtemp,
  rm,
  readFile,
  writeFile,
  readdir,
  chmod,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import sharp from "sharp";
const home = await mkdtemp(join(tmpdir(), "mrai story "));
await (
  await import("node:fs/promises")
).writeFile(
  join(home, "settings.json"),
  JSON.stringify({
    locale: "en",
    codex: "",
    claude: "",
    recent: [],
    accepted: 1,
  }),
);
const plan = {
  title: "Rain on the Roof",
  synopsis: "Aoi waits on the school roof for someone who never comes.",
  beats: [
    {
      part: "ki",
      summary: "Aoi climbs to the roof.",
      firstPage: 1,
      lastPage: 1,
    },
    { part: "ten", summary: "The door opens.", firstPage: 2, lastPage: 2 },
  ],
  pages: [
    {
      number: 1,
      purpose: "Set the mood",
      panels: [
        {
          size: "large",
          camera: "establishing",
          angle: "high",
          characters: [],
          action: "A school roof in heavy rain.",
          dialogue: [],
          sfx: ["ザーッ"],
        },
        {
          size: "medium",
          camera: "mid",
          angle: "eye",
          characters: ["Aoi"],
          action: "Aoi at the railing.",
          dialogue: [{ speaker: "Aoi", text: "Late again." }],
          sfx: [],
        },
        {
          size: "small",
          camera: "close",
          angle: "eye",
          characters: ["Aoi"],
          action: "Her hand tightens on the umbrella.",
          dialogue: [],
          sfx: [],
        },
      ],
    },
    {
      number: 2,
      purpose: "The reveal",
      panels: [
        {
          size: "splash",
          camera: "close",
          angle: "low",
          characters: ["Aoi"],
          action: "Aoi turns as the door bangs open.",
          dialogue: [],
          sfx: ["バン"],
        },
      ],
    },
  ],
};
await writeFile(join(home, "plan.json"), JSON.stringify(plan));
await sharp({
  create: { width: 300, height: 200, channels: 3, background: "#fff" },
})
  .png()
  .toFile(join(home, "sheet.png"));
await writeFile(
  join(home, "scaffold.json"),
  JSON.stringify({
    world: {
      setting: "A rainy coastal town.",
      era: "Present day",
      rules: ["No supernatural elements"],
      locations: [
        {
          name: "School roof",
          description: "Where Aoi waits",
          look: "water tank, fence",
        },
      ],
      props: [{ name: "Clear umbrella", description: "Haru's" }],
    },
    cast: [
      {
        name: "Aoi",
        role: "protagonist",
        age: "15",
        height: "152 cm",
        want: "Return the umbrella",
        need: "Say what she feels",
        flaw: "Waits instead of acting",
        arc: "From waiting to choosing",
        voice: "Quiet; 一人称 私",
        look: "short black bob, navy sailor uniform",
        silhouette: "small frame, big round umbrella",
        relationships: [],
      },
    ],
    issues: [
      {
        severity: "major",
        issue: "No antagonist",
        fix: "Give the rain a deadline",
      },
    ],
    strengths: ["Clear image"],
    art: {
      detail: "detailed",
      faces: "manga",
      backgrounds: "full",
      line: "scratchy",
      blacks: "heavy",
      notes: "rain-soaked and gritty",
    },
  }),
);
await writeFile(
  join(home, "pitch.json"),
  JSON.stringify({
    title: "The Umbrella We Never Closed",
    logline: "A first-year waits on the roof every rainy day.",
    format: "one-shot",
    demographic: "shojo",
    genres: ["Romance"],
    premise: "Aoi waits on the roof for the senior who lent her an umbrella.",
    hook: "The note inside the umbrella.",
    themes: ["waiting", "first love"],
    tone: "quiet, bittersweet",
    targets: [
      { name: "Shojo newcomer award", why: "short one-shots", pages: "31-45" },
    ],
    comparables: [
      {
        title: "Kimi ni Todoke",
        closeness: "shares-elements",
        overlap: "shy heroine",
        differ: "one day",
        url: "https://anilist.co/manga/33378",
      },
    ],
    strengths: ["Clear central image"],
    risks: [
      {
        severity: "fatal",
        issue: "No obstacle",
        why: "Nothing to overcome",
        fix: "Add a deadline",
      },
    ],
    scores: {
      originality: 4,
      hook: 5,
      marketFit: 5,
      clarity: 7,
      feasibility: 8,
    },
    verdict: "not-ready",
    nextSteps: ["Define the obstacle"],
  }),
);
const claude = join(home, "claude-fixture.cjs");
await writeFile(
  claude,
  `#!/usr/bin/env node
const fs=require('node:fs')
const a=process.argv.slice(2)
if(a.includes('--version'))console.log('2.0.0 (Claude Code)')
else if(a[0]==='auth')console.log(JSON.stringify({loggedIn:true}))
else{let i='';process.stdin.on('data',d=>i+=d).on('end',()=>{fs.writeFileSync('stdin-seen.md',i);fs.writeFileSync('args-seen.json',JSON.stringify(a))
const out=(o)=>console.log(JSON.stringify(o))
const review={verdict:'revise',scores:{hook:4,pacing:6},strengths:['Clear image'],issues:[{severity:'major',where:'p.1',issue:'Hook too late',fix:'Open on the umbrella'}],summary:'Fixable.'}
if(i.startsWith('Recommend where'))out({type:'result',is_error:false,result:'',structured_output:{targets:[{name:'Shojo Newcomer Award',publisher:'Shueisha',kind:'contest',pages:'2',deadline:'2027-03-31',fit:'Short shojo one-shots',requirements:'B4, 600 dpi',url:'https://example.com/award',verify:true}],recommendation:'Aim for the newcomer award.',risks:[]},total_cost_usd:0})
else if(i.includes('reviewing a chapter plot')||i.includes('reviewing one page of a name'))out({type:'result',is_error:false,result:'',structured_output:review,total_cost_usd:0})
else if(i.startsWith('Draft the settings'))out({type:'result',is_error:false,result:'',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_SCAFFOLD,'utf8')),total_cost_usd:0})
else if(i.startsWith('Draft the'))out({type:'result',is_error:false,result:'',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PITCH,'utf8')),total_cost_usd:0})
else if(i.includes('storyboard writer'))out({type:'result',is_error:false,result:'ok',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PLAN,'utf8')),total_cost_usd:0})
else{const reply=i.includes('write it down')?'Noted.\\n<doc title="Aoi notes">Aoi waits on the roof every rainy day.</doc>':'**Fatal:** nothing stops her.'
out({type:'result',is_error:false,result:reply,session_id:'fake-session',total_cost_usd:0})}})}
`,
);
const codex = join(home, "codex-fixture.cjs");
await writeFile(
  codex,
  `#!/usr/bin/env node
const fs=require('node:fs')
const a=process.argv
if(a.includes('--version'))console.log('codex fixture')
else if(a.includes('status'))console.log('Logged in')
else if(a.includes('read-only')){let i='';process.stdin.on('data',d=>i+=d).on('end',()=>{fs.writeFileSync('stdin-seen.md',i);fs.writeFileSync('result.md','Codex here: you said she waits on the roof.')})}
else{fs.copyFileSync(fs.existsSync('inputs/frames.png')?'inputs/frames.png':process.env.FIXTURE_IMG,'out/generated.png');fs.writeFileSync('result.md','ok')}
`,
);
await chmod(claude, 0o755);
await chmod(codex, 0o755);
const app = await _electron.launch({
  args: ["."],
  env: {
    ...process.env,
    MRAI_TEST_HOME: home,
    CLAUDE_BIN: claude,
    CODEX_BIN: codex,
    FIXTURE_PLAN: join(home, "plan.json"),
    FIXTURE_PITCH: join(home, "pitch.json"),
    FIXTURE_SCAFFOLD: join(home, "scaffold.json"),
    FIXTURE_IMG: join(home, "sheet.png"),
  },
});
const folder = join(home, "Guide Test.mrai");
const project = async () =>
  JSON.parse(await readFile(join(folder, "project.json"), "utf8"));
/** Job folders whose stdin contained `text`. */
const jobsSeeing = async (text) => {
  const dir = join(folder, "jobs");
  const out = [];
  for (const d of await readdir(dir)) {
    const f = await readFile(join(dir, d, "stdin-seen.md"), "utf8").catch(
      () => "",
    );
    if (f.includes(text)) out.push(d);
  }
  return out;
};
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  const heading = (n) =>
    page.locator(".guideMain h3").filter({ hasText: n }).waitFor();
  const proceed = (to) =>
    page.getByRole("button", { name: "Proceed to " + to, exact: true });
  await click("New project");
  await page.locator("dialog input").fill("Guide Test");
  await click("Create project");
  const story = page.locator(".storyDesk");
  await story.getByRole("tab", { name: "Steps" }).click();
  // 1. concept: Proceed waits for a 企画書
  await heading("1. Concept");
  assert.equal(await proceed("World, cast and art style").isDisabled(), true);
  await story
    .getByLabel("Message to the editor")
    .fill("A girl waits on a roof in the rain. Please write it down.");
  await click("Send");
  await story.getByText("Saved to documents: Aoi notes").waitFor();
  // switch to Codex: same conversation, the other model reads all of it plus the documents
  await click("Codex");
  await story
    .getByLabel("Message to the editor")
    .fill("What did I say before?");
  await click("Send");
  await story.getByText(/Codex here/).waitFor();
  await story.locator(".msg.pending").waitFor({ state: "detached" });
  assert.equal(await story.locator(".msg").count(), 4);
  const seen = await jobsSeeing("What did I say before?");
  assert.equal(seen.length, 1);
  const codexPrompt = await readFile(
    join(folder, "jobs", seen[0], "stdin-seen.md"),
    "utf8",
  );
  assert.match(codexPrompt, /A girl waits on a roof in the rain/);
  assert.match(codexPrompt, /Aoi waits on the roof every rainy day/);
  await click("Claude");
  await click("Draft 企画書 + scores");
  await story.getByText("Not ready", { exact: true }).waitFor();
  await proceed("World, cast and art style").click();
  // 2. world: the scaffold brings the cast and an art style
  await heading("2. World, cast and art style");
  assert.equal(
    (await project()).bible.premise,
    "Aoi waits on the roof for the senior who lent her an umbrella.",
  );
  await click("Draft world and cast");
  await story
    .locator("li.major")
    .filter({ hasText: "No antagonist" })
    .waitFor();
  await proceed("Target magazine").click();
  await heading("3. Target magazine");
  let p = await project();
  assert.deepEqual(
    p.characters.map((c) => c.name),
    ["Aoi"],
  );
  assert.equal(p.bible.art.detail, "detailed");
  assert.equal(p.bible.art.notes, "rain-soaked and gritty");
  // 3. target
  await click("Research contests and magazines");
  await click("Aim for this");
  await proceed("Character sheets").click();
  // 4. sheets: Proceed waits until every character has one
  await heading("4. Character sheets");
  assert.equal(await proceed("Plot").isDisabled(), true);
  await click("Draw all missing sheets (1)");
  await story.locator(".castBlock .sheetThumb img").first().waitFor();
  await proceed("Plot").click();
  // 5. plot
  await heading("5. Plot");
  await click("Plan with Claude");
  await story.locator(".beats li").first().waitFor();
  await click("Review plot");
  await story.getByText("Hook too late").first().waitFor();
  await proceed("Storyboards").click();
  // 6. storyboards: blue for every page, then pencil over each blue
  await heading("6. Storyboards");
  assert.equal(await proceed("Board").isDisabled(), true);
  await click("Storyboard every page");
  await story.getByText("2 of 2 pages storyboarded").waitFor();
  await story.locator(".boardPair img").nth(3).waitFor();
  assert.equal(await story.locator(".boardPair img").count(), 4);
  p = await project();
  for (const cp of p.series.chapters[0].pages)
    assert.deepEqual(Object.values(cp.nameMedium).sort(), ["blue", "pencil"]);
  const pencilJobs = [];
  for (const d of await readdir(join(folder, "jobs")))
    if (
      await readFile(join(folder, "jobs", d, "inputs", "rough.png")).catch(
        () => null,
      )
    )
      pencilJobs.push(d);
  assert.equal(pencilJobs.length, 2);
  // storyboards get the character's reference sheet so people stay on model
  let withSheet = 0;
  for (const d of await readdir(join(folder, "jobs")))
    if (
      await readFile(
        join(folder, "jobs", d, "inputs", "character-1.png"),
      ).catch(() => null)
    )
      withSheet++;
  assert.ok(
    withSheet >= 2,
    "storyboard jobs with a character sheet: " + withSheet,
  );
  // read it as a book: pin a note on a panel and write a page note
  await click("Read");
  const reader = page.getByRole("dialog", { name: "Storyboard reader" });
  await reader.locator(".leafArt img").first().waitFor();
  const box = await reader.locator(".leafArt").first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.5);
  await reader
    .getByRole("textbox", { name: "Pin 1" })
    .first()
    .fill("Make her smaller in frame");
  await reader.getByLabel("Page note").first().click();
  await reader.getByLabel("Page note").first().fill("Too static overall");
  await reader.getByRole("textbox", { name: "Pin 1" }).first().click();
  await page.waitForTimeout(800);
  await reader.getByRole("button", { name: "Close", exact: true }).click();
  await reader.waitFor({ state: "detached" });
  {
    const pr = JSON.parse(await readFile(join(folder, "project.json"), "utf8"));
    const pgs = pr.series.chapters[0].pages;
    const pinned = pgs.find((x) => x.pins.length);
    assert.ok(pinned, "a page has a pin");
    assert.equal(pinned.pins[0].text, "Make her smaller in frame");
    assert.ok(pinned.pins[0].panel >= 1, "pin knows its panel");
    assert.ok(pgs.some((x) => x.pageNote === "Too static overall"));
  }
  await proceed("Board").click();
  await heading("7. Board");
  await story.getByText(/Pre-production complete/).waitFor();
  // going back keeps everything
  await click("1. Concept");
  await heading("1. Concept");
  await story.locator(".msg").nth(3).waitFor();
  assert.equal(await story.locator(".msg").count(), 4);
  assert.equal((await project()).pre.done.storyboard !== undefined, true);
  // documents: generated from every step, plus the editor's note; agents read the notes
  await story.getByRole("tab", { name: "Documents" }).click();
  await click("Pitch (企画書)");
  await story
    .locator(".docView")
    .getByText("The Umbrella We Never Closed")
    .waitFor();
  await click("Aoi notes");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("textarea")].some((t) =>
      /every rainy day/.test(t.value),
    ),
  );
  await click("Aoi");
  await story
    .locator(".docView")
    .getByText(/short black bob/)
    .waitFor();
  await click("New note");
  await story.getByLabel("Title").fill("Ending idea");
  await story
    .getByLabel("Text (Markdown)")
    .fill("She finally leaves the roof.");
  await click("Save note");
  await story.getByRole("button", { name: "Ending idea" }).waitFor();
  await click("Aoi 1");
  await story.locator(".docView img").waitFor();
  for (const f of [
    "01 Pitch.md",
    "02 World.md",
    "03 Characters/Aoi.md",
    "04 Art style.md",
    "05 Target.md",
    "06 Chapters/Chapter 1.md",
    "notes/Aoi notes.md",
    "notes/Ending idea.md",
  ])
    await readFile(join(folder, "docs", f));
  console.log("Guide desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
