// The studio chat end to end with stand-in CLIs: the editor drives pre-production through actions.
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
const say=(t)=>out({type:'result',is_error:false,result:t,session_id:'s',total_cost_usd:0})
const review={verdict:'rework',scores:{hook:3,pacing:5},strengths:[],issues:[{severity:'fatal',where:'whole',issue:'Nothing at stake',fix:'Give her a deadline'}],summary:'Rework.'}
if(i.startsWith('Recommend where'))out({type:'result',is_error:false,result:'',structured_output:{targets:[{name:'Shojo Newcomer Award',publisher:'Shueisha',kind:'contest',pages:'2',deadline:'2027-03-31',fit:'Short one-shots',requirements:'B4',url:'https://example.com/award',verify:true}],recommendation:'Aim for it.',risks:[]},total_cost_usd:0})
else if(i.includes('reviewing a chapter plot'))out({type:'result',is_error:false,result:'',structured_output:review,total_cost_usd:0})
else if(i.startsWith('Draft the settings'))out({type:'result',is_error:false,result:'',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_SCAFFOLD,'utf8')),total_cost_usd:0})
else if(i.startsWith('Draft the'))out({type:'result',is_error:false,result:'',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PITCH,'utf8')),total_cost_usd:0})
else if(i.includes('storyboard writer'))out({type:'result',is_error:false,result:'ok',structured_output:JSON.parse(fs.readFileSync(process.env.FIXTURE_PLAN,'utf8')),total_cost_usd:0})
else if(i.includes('write it up'))say('Thin, but there is a hook.\\n<action kind="draftPitch" run="suggest">Draft the pitch</action>')
else if(i.startsWith('[App] The 企画書'))say('Originality is a 4: too close to Kimi ni Todoke.\\n<doc title="Pitch notes">Needs a real obstacle.</doc>\\n<action kind="proceed" run="suggest">Move on to the world</action>')
else if(i.includes('build the world'))say('Building it now.\\n<action kind="draftWorld" run="now">Draft the world</action>')
else if(i.startsWith('[App] The world'))say('Aoi has no antagonist.\\n<action kind="proceed" run="suggest">Move on to the target</action>')
else if(i.includes('find targets'))say('Researching.\\n<action kind="researchTargets" run="now">Research targets</action>')
else if(i.startsWith('[App] The contest'))say('The newcomer award fits.\\n<action kind="chooseTarget" index="0" run="suggest">Aim for the Shojo Newcomer Award</action>\\n<action kind="proceed" run="suggest">Move on to character sheets</action>')
else if(i.includes('draw the sheets'))say('Drawing.\\n<action kind="drawSheets" run="now">Draw the sheets</action>')
else if(i.startsWith('[App] All reference'))say('Sheets look distinct.\\n<action kind="proceed" run="suggest">Move on to the plot</action>')
else if(i.includes('plan it'))say('Planning.\\n<action kind="planChapter" pages="2" structure="kishotenketsu" run="now">Plan the chapter</action>')
else if(i.startsWith('[App] The chapter plan'))say('Planned. Let me review it.\\n<action kind="reviewPlot" run="suggest">Review the plot</action>')
else if(i.startsWith('[App] The plot review'))say('Fatal: nothing at stake. The problem is the premise.\\n<action kind="goTo" step="concept" run="suggest">Go back and fix the concept</action>\\n<action kind="proceed" run="suggest">Storyboard anyway</action>')
else if(i.includes('draw storyboards'))say('Drawing every page.\\n<action kind="storyboardAll" run="now">Storyboard every page</action>')
else if(i.startsWith('[App] Every page'))say('All pages have blue and pencil.\\n<action kind="proceed" run="suggest">Move on to the board</action>')
else if(i.includes('go back to the plot'))say('Going back.\\n<action kind="goTo" step="plot" run="now">Back to the plot</action>')
else if(i.startsWith('[App] The project is now on the plot'))say('We are on the plot again.')
else say('Tell me more.')})}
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
else if(a.includes('read-only')){let i='';process.stdin.on('data',d=>i+=d).on('end',()=>{fs.writeFileSync('stdin-seen.md',i);fs.writeFileSync('result.md','Codex here: she waits on the roof.')})}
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
const folder = join(home, "Studio Test.mrai");
const project = async () =>
  JSON.parse(await readFile(join(folder, "project.json"), "utf8"));
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => {
    console.error("PAGEERR", e.stack);
    process.exitCode = 1;
  });
  const click = (n) =>
    page.getByRole("button", { name: n, exact: true }).click();
  const chat = page.locator(".studioChat");
  const say = async (text) => {
    await chat.getByLabel("Message to the editor").fill(text);
    await chat.getByRole("button", { name: "Send", exact: true }).click();
  };
  const step = (n) =>
    page
      .locator(".rail button[aria-current=step]")
      .filter({ hasText: n })
      .waitFor();
  const offer = (label) =>
    chat.getByRole("button", { name: label, exact: true });
  await click("New project");
  await page.locator("dialog input").fill("Studio Test");
  await click("Create project");
  await page
    .getByRole("tab", { name: "Story and planning", exact: true })
    .click();
  // the studio opens first with the editor's greeting
  await chat.getByText(/Hi, I'm your editor/).waitFor();
  await step("1. Concept");
  // walk the steps by clicking; autopilot is checked at the end
  await page.getByLabel("Autopilot").uncheck();
  await say("A girl waits on a roof in the rain.");
  await chat.getByText("Tell me more.").waitFor();
  // Codex picks up the same conversation
  await click("Codex");
  await say("What do you remember?");
  await chat.getByText(/Codex here/).waitFor();
  const jobs = join(folder, "jobs");
  let codexSaw = "";
  for (const d of await readdir(jobs)) {
    const f = await readFile(join(jobs, d, "stdin-seen.md"), "utf8").catch(
      () => "",
    );
    if (f.includes("What do you remember?")) codexSaw = f;
  }
  assert.match(codexSaw, /A girl waits on a roof in the rain/);
  await click("Claude");
  // concept: the editor offers the pitch; when it's done the app reports back, the editor critiques and files a note
  await say("She wants to return his umbrella. Can you write it up?");
  await offer("Draft the pitch").click();
  await offer("Move on to the world").click();
  await step("2. World, cast and art style");
  assert.equal(
    (await project()).bible.premise,
    "Aoi waits on the roof for the senior who lent her an umbrella.",
  );
  await page
    .locator(".studioSide")
    .getByText(/Needs a real obstacle|Premise/)
    .first()
    .waitFor();
  // world: asked to go ahead, the editor runs the draft itself
  await say("Please build the world.");
  await offer("Move on to the target").click();
  await step("3. Target magazine");
  let p = await project();
  assert.deepEqual(
    p.characters.map((c) => c.name),
    ["Aoi"],
  );
  // target
  await say("Can you find targets?");
  await offer("Aim for the Shojo Newcomer Award").click();
  await offer("Move on to character sheets").click();
  await step("4. Character sheets");
  assert.equal((await project()).route.name, "Shojo Newcomer Award");
  // sheets
  await say("Yes, draw the sheets.");
  await offer("Move on to the plot").click();
  await step("5. Plot");
  assert.equal((await project()).characters[0].sheets.length, 1);
  // plot: the review finds a fatal problem and the editor offers to go back
  await say("Okay, plan it.");
  await offer("Review the plot").click();
  await offer("Go back and fix the concept").waitFor();
  await offer("Storyboard anyway").click();
  await step("6. Storyboards");
  // storyboards: the grid takes the main area
  await say("Please draw storyboards.");
  await offer("Move on to the board").click();
  await step("7. Board");
  await page.locator(".studioBody.boards .boardPair img").nth(3).waitFor();
  p = await project();
  for (const cp of p.series.chapters[0].pages)
    assert.deepEqual(Object.values(cp.nameMedium).sort(), ["blue", "pencil"]);
  // going back keeps the whole conversation
  const count = await chat.locator(".msg").count();
  await page.locator(".rail button").filter({ hasText: "1. Concept" }).click();
  await step("1. Concept");
  assert.equal(await chat.locator(".msg").count(), count);
  // autopilot: the editor moves the project itself and starts the new step on its own
  await page.getByLabel("Autopilot").check();
  await say("Please go back to the plot.");
  await step("5. Plot");
  await chat.getByText("We are on the plot again.").waitFor();
  // the editor's note was filed with the documents
  await readFile(join(folder, "docs", "notes", "Pitch notes.md"));
  console.log("Studio desktop workflow passed");
} finally {
  await app.close();
  await rm(home, { recursive: true, force: true });
}
