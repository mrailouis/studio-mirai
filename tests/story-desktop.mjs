// M6: premise → Claude chapter plan → name sketches → layouts → board, with stand-in CLIs.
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
if(i.startsWith('Recommend where'))out({type:'result',is_error:false,result:'',session_id:'fake-route',structured_output:{targets:[{name:'Shojo Newcomer Award',publisher:'Shueisha',kind:'contest',pages:'2',deadline:'2027-03-31',fit:'Short shojo one-shots',requirements:'B4, 600 dpi',url:'https://example.com/award',verify:true}],recommendation:'Aim for the newcomer award.',risks:[{severity:'major',issue:'Quiet premise',fix:'Sharpen the hook'}]},total_cost_usd:0})
else if(i.includes('reviewing a chapter plot')||i.includes('reviewing one page of a name'))out({type:'result',is_error:false,result:'',structured_output:review,total_cost_usd:0})
else if(i.startsWith('Draft the settings'))out({type:'result',is_error:false,result:'',session_id:'fake-settings',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_SCAFFOLD,'utf8')),total_cost_usd:0})
else if(i.startsWith('Draft the'))out({type:'result',is_error:false,result:'',session_id:'fake-session',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PITCH,'utf8')),total_cost_usd:0})
else if(i.includes('storyboard writer'))out({type:'result',is_error:false,result:'ok',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PLAN,'utf8')),total_cost_usd:0})
else{const reply='**What works:** the umbrella image.\\n\\n- Fatal: nothing stops her.\\n- Major: this is close to [Kimi ni Todoke](https://anilist.co/manga/33378).'
for(const w of reply.match(/.{1,12}/gs))out({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:w}}})
out({type:'result',is_error:false,result:reply,session_id:'fake-session',total_cost_usd:0.01})}})}
`,
);
const codex = join(home, "codex-fixture.cjs");
await writeFile(
  codex,
  `#!/usr/bin/env node
const fs=require('node:fs')
if(process.argv.includes('--version'))console.log('codex fixture')
else if(process.argv.includes('status'))console.log('Logged in')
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
const shots = process.env.MRAI_SHOTS;
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  await click("New project");
  await page.locator("dialog input").fill("未来 Test");
  await click("Create project");
  const story = page.locator(".storyDesk");
  // the individual tools: editor chat, then the 企画書 into the bible
  await story.getByRole("tab", { name: "Editor", exact: true }).click();
  await story
    .getByLabel("Message to the editor")
    .fill("A one-shot about a girl waiting on a roof in the rain.");
  await click("Send");
  await story
    .locator(".msg.editor")
    .getByRole("link", { name: "Kimi ni Todoke" })
    .waitFor();
  await click("Draft 企画書 + scores");
  await story.getByText("Not ready", { exact: true }).waitFor();
  await story.locator("li.fatal").filter({ hasText: "No obstacle" }).waitFor();
  await click("Use this 企画書 for the story bible");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("textarea")].some((t) =>
      t.value.startsWith("Aoi waits on the roof"),
    ),
  );
  // bible and cast
  await story.getByRole("tab", { name: "Bible and cast" }).click();
  // settings conversation → drafted world and cast → applied to the bible
  await story
    .getByLabel("Message to the editor")
    .fill("A shy first-year and the senior who lent her an umbrella.");
  await click("Send");
  await story.locator(".msg.editor").first().waitFor();
  await click("Draft world and cast");
  await story
    .locator("li.major")
    .filter({ hasText: "No antagonist" })
    .waitFor();
  await click("Use this world and cast");
  await story.locator(".castBlock").filter({ hasText: "Aoi" }).waitFor();
  await story.getByLabel("Tone", { exact: true }).fill("quiet, melancholy");
  await story.getByLabel("Detail", { exact: true }).selectOption("standard");
  await story.getByLabel("Style notes").fill("thick outlines");
  await click("Save bible and cast");
  await story.getByRole("button", { name: "Saved", exact: true }).waitFor();
  {
    const { readFile } = await import("node:fs/promises");
    const saved = JSON.parse(
      await readFile(join(home, "未来 Test.mrai/project.json"), "utf8"),
    );
    assert.equal(saved.bible.art.detail, "standard");
    assert.equal(saved.bible.art.notes, "thick outlines");
  }
  await story
    .locator(".castBlock")
    .first()
    .getByRole("button", { name: "Draw reference sheet" })
    .click();
  await story.locator(".castBlock .sheetThumb img").first().waitFor();
  // poses
  await story.getByRole("tab", { name: "Poses" }).click();
  await click("Add 18 preset poses");
  await story.locator(".poseList li").nth(17).waitFor();
  // route: research, aim; the planner then defaults to its page count
  await story.getByRole("tab", { name: "Route" }).click();
  await click("Research contests and magazines");
  await click("Aim for this");
  await story
    .getByRole("button", { name: "Aiming here", exact: true })
    .waitFor();
  // plan
  await story.getByRole("tab", { name: "Chapters" }).click();
  assert.equal(
    await story.getByLabel("Pages", { exact: true }).inputValue(),
    "2",
  );
  await click("Plan with Claude");
  await story
    .getByRole("heading", { name: /Chapter 1: Rain on the Roof/ })
    .waitFor();
  await story.locator(".chapterPage").nth(1).waitFor();
  await story.locator(".beat.ten").waitFor();
  // name sketch for page 1 (Codex), local thumb for page 2
  await story
    .locator(".chapterPage")
    .first()
    .getByRole("button", { name: "Draw name sketch" })
    .click();
  await story
    .locator(".chapterPage")
    .first()
    .locator("img.nameThumb")
    .waitFor();
  await story.locator(".chapterPage").nth(1).locator("svg.nameThumb").waitFor();
  // plot review, name review, ネームOK
  await click("Review plot");
  await story
    .locator(".chapterView > .review")
    .locator("li.major")
    .filter({ hasText: "p.1: Hook too late" })
    .waitFor();
  await story
    .locator(".chapterPage")
    .first()
    .getByRole("button", { name: "Review name" })
    .click();
  await story.locator(".chapterPage").first().locator(".review").waitFor();
  await story
    .locator(".chapterPage")
    .first()
    .getByRole("button", { name: "Approve name (ネームOK)" })
    .click();
  await story
    .locator(".chapterPage")
    .first()
    .getByText("ネームOK", { exact: true })
    .waitFor();
  await click("Lay out every page");
  await page.getByRole("tab", { name: "Pages", exact: true }).click();
  await page.locator(".pageStrip button").nth(1).waitFor();
  if (shots)
    await page.screenshot({ path: join(shots, "story.png"), fullPage: true });
  // lettering from the plan on the first laid-out page, then preflight
  await page.locator(".pageStrip button").first().click();
  await click("Letter from the plan");
  await page.locator(".letterList li").first().waitFor();
  await click("Save page");
  await page
    .locator(".pageDesk")
    .getByRole("button", { name: "Saved", exact: true })
    .first()
    .waitFor();
  await page
    .getByRole("tab", { name: "Story and planning", exact: true })
    .click();
  await story.getByRole("tab", { name: "Chapters" }).click();
  await click("Preflight");
  await story
    .locator(".submitBox:not(.workflowGuide) .risks li")
    .first()
    .waitFor();
  assert.match(
    await story.locator(".submitBox:not(.workflowGuide)").innerText(),
    /No final art/,
  );
  // board
  await story.getByRole("tab", { name: "Board" }).click();
  await story
    .getByRole("region", { name: "Layout" })
    .locator("article")
    .nth(1)
    .waitFor();
  await story.getByLabel("Due").first().fill("2027-01-10");
  // files
  const folder = join(home, "未来 Test.mrai");
  const project = JSON.parse(
    await readFile(join(folder, "project.json"), "utf8"),
  );
  const ch = project.series.chapters[0];
  assert.equal(ch.title, "Rain on the Roof");
  assert.equal(ch.pages[0].names.length, 1);
  assert.ok(ch.pages.every((p) => p.layout));
  assert.equal(
    project.characters[0].look,
    "short black bob, navy sailor uniform",
  );
  assert.equal(project.characters[0].details.flaw, "Waits instead of acting");
  assert.equal(project.characters[0].sheets.length, 1);
  assert.equal(project.bible.world.rules[0], "No supernatural elements");
  assert.equal(project.locations[0].name, "School roof");
  assert.equal(project.poses.length, 18);
  assert.equal(project.route.name, "Shojo Newcomer Award");
  assert.deepEqual(
    ch.reviews.map((r) => r.kind),
    ["plot", "name"],
  );
  assert.equal(ch.pages[0].nameOk, true);
  const jobs = join(folder, "jobs");
  const planDir = (await readdir(jobs)).find((d) => d.includes("-plan-"));
  const asked = await readFile(join(jobs, planDir, "stdin-seen.md"), "utf8");
  assert.match(asked, /Aoi: .*Look: short black bob/);
  assert.match(asked, /quiet, melancholy/);
  assert.match(asked, /Aoi waits on the roof/);
  const chatDir = (await readdir(jobs)).find((d) => d.includes("-chat-"));
  const chatArgs = JSON.parse(
    await readFile(join(jobs, chatDir, "args-seen.json"), "utf8"),
  );
  assert.ok(
    chatArgs.includes("WebSearch,WebFetch") &&
      chatArgs.includes("--append-system-prompt"),
  );
  assert.equal(project.pitch.verdict, "not-ready");
  const layoutFile = (await readdir(join(folder, "pages"))).find((f) =>
    f.endsWith(".json"),
  );
  const laid = JSON.parse(
    await readFile(join(folder, "pages", layoutFile), "utf8"),
  );
  assert.ok(
    Object.values(laid.assign).some((a) => /short black bob/.test(a.text)),
  );
  await page.getByLabel("Language").selectOption("ja");
  await story.getByRole("tab", { name: "進行表" }).waitFor();
  console.log("Story desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
