// Run with a LOCAL backend + frontend on a seeded throw-away database (see e2e/README.md, or just `npm run suite`).
// Admin idea management (create with skills, interests and a roadmap; edit; publish; unpublish; drafts) and the
// pager on the public ideas list. It creates one idea through the form and 22 more through the API.
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const API = process.env.E2E_API || "http://localhost:5099/api/v1";
const stamp = Date.now().toString().slice(-8);
const pw = "Password1";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || pw;
const title = `E2E Form Idea ${stamp}`;
const renamed = `${title} renamed`;
const pagerPrefix = `E2E Pager ${stamp}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await adminCtx.newPage();
const visitor = await visitorCtx.newPage();
for (const p of [page, visitor]) p.setDefaultTimeout(10000);
const consoleErrors = [];
for (const p of [page, visitor]) {
  p.on("console", (m) => m.type() === "error" && consoleErrors.push(`${m.text()} @ ${p.url()}`));
  p.on("pageerror", (e) => consoleErrors.push(`pageerror ${e.message}`));
}

const results = [];
let step = 0;
async function check(name, fn) {
  step += 1;
  try {
    await fn();
    results.push({ ok: true, name });
    console.log(`  ok   ${String(step).padStart(2)}. ${name}`);
  } catch (e) {
    results.push({ ok: false, name, err: e.message.split("\n")[0] });
    console.log(`  FAIL ${String(step).padStart(2)}. ${name}\n         ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `fail-phase10-${step}.png` }).catch(() => {});
  }
}
const visible = (loc) => loc.first().waitFor({ state: "visible" });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const json = async (res) => (await res.json());

async function adminToken() {
  const res = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  return (await res.json()).data.accessToken;
}
const token = await adminToken();
const auth = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
const publicList = async (search) => (await json(await fetch(`${API}/ideas?limit=100&search=${encodeURIComponent(search)}`))).data.ideas;
const adminList = async (search) => (await json(await fetch(`${API}/ideas?limit=100&includeDrafts=true&search=${encodeURIComponent(search)}`, { headers: auth }))).data.ideas;

// 22 published ideas through the API, for the pager.
for (let i = 1; i <= 22; i += 1) {
  const res = await fetch(`${API}/ideas`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({
      title: `${pagerPrefix} ${String(i).padStart(2, "0")}`,
      summary: "A short summary of at least ten characters.",
      description: "A longer description of the business idea, for the pager check.",
      difficulty: "BEGINNER",
      estimatedCostMin: 1000,
      estimatedCostMax: 5000,
      category: "Craft",
      isPublished: true,
    }),
  });
  assert(res.status === 201, `could not create pager idea ${i} (${res.status})`);
}

console.log("\nAdmin builds an idea in the form");
await check("1. the admin signs in and opens Business Ideas", async () => {
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(adminEmail);
  await page.getByLabel("Password").fill(adminPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/admin");
  await page.goto(`${WEB}/admin/ideas`);
  await visible(page.getByRole("heading", { name: "Business Ideas" }));
});

await check("2. a new idea is created as a draft with a skill, an interest and two roadmap steps", async () => {
  await page.getByRole("button", { name: "+ New Idea" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Summary (short)").fill("Make and sell something useful from home.");
  await page.getByLabel("Full description").fill("A full description of the idea, long enough to pass the check.");
  await page.getByLabel("Category").fill("Craft");
  await page.getByRole("group", { name: "Skills this idea needs" }).getByRole("button").first().click();
  await page.getByRole("group", { name: "Interests it appeals to" }).getByRole("button").first().click();
  for (const [i, t] of ["Test the market", "Open the doors"].entries()) {
    await page.getByRole("button", { name: "+ Add a step" }).click();
    await page.getByLabel("Step title").nth(i).fill(t);
    await page.getByLabel("What the learner does").nth(i).fill("Do this step carefully and write down what you learn.");
  }
  await page.getByRole("button", { name: "Create idea" }).click();
  await visible(page.getByRole("status").filter({ hasText: "Business idea created." }));
  await visible(page.locator("h3", { hasText: title }));
});

await check("3. the list marks it Draft, visitors cannot see it, admins can", async () => {
  const card = page.locator(".receipt-card", { has: page.locator("h3", { hasText: title }) });
  await visible(card.getByText("Draft", { exact: true }));
  assert((await publicList(title)).length === 0, "a draft is visible to visitors");
  const mine = (await adminList(title)).find((i) => i.title === title);
  assert(mine && mine.isPublished === false, "the admin list does not include the draft");
  assert((await fetch(`${API}/ideas/${mine.id}`)).status === 404, "a visitor can open the draft");
});

await check("4. it was saved with its skill, interest and steps (as the API sees them)", async () => {
  const mine = (await adminList(title)).find((i) => i.title === title);
  const full = (await json(await fetch(`${API}/ideas/${mine.id}`, { headers: auth }))).data.idea;
  assert(full.ideaSkills.length === 1, `expected 1 skill, saw ${full.ideaSkills.length}`);
  assert(full.ideaInterests.length === 1, `expected 1 interest, saw ${full.ideaInterests.length}`);
  assert(full.roadmap && full.roadmap.steps.map((s) => s.title).join("|") === "Test the market|Open the doors", "the roadmap steps are wrong");
});

console.log("\nAdmin edits and publishes it");
await check("5. Edit opens the idea filled in; renaming and reordering the steps is saved", async () => {
  await page.getByRole("button", { name: `Edit ${title}` }).click();
  await visible(page.getByRole("form", { name: "Edit business idea" }));
  assert((await page.getByLabel("Title", { exact: true }).inputValue()) === title, "the form did not load the title");
  assert((await page.getByLabel("Step title").nth(1).inputValue()) === "Open the doors", "the form did not load the steps");
  await page.getByLabel("Title", { exact: true }).fill(renamed);
  await page.getByRole("button", { name: "Move step 2 up" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await visible(page.getByRole("status").filter({ hasText: "Business idea updated." }));
  const mine = (await adminList(renamed)).find((i) => i.title === renamed);
  assert(mine, "the renamed idea was not found");
  assert(mine.isPublished === false, "renaming published the draft");
  const full = (await json(await fetch(`${API}/ideas/${mine.id}`, { headers: auth }))).data.idea;
  assert(full.ideaSkills.length === 1 && full.ideaInterests.length === 1, "renaming lost the skills or interests");
  assert(full.roadmap.steps.map((s) => s.title).join("|") === "Open the doors|Test the market", "the new step order was not saved");
});

await check("6. Publish makes it visible to a visitor, with its roadmap in the new order", async () => {
  await page.getByRole("button", { name: `Publish ${renamed}` }).click();
  await visible(page.getByRole("status").filter({ hasText: "Idea published" }));
  const found = (await publicList(renamed)).find((i) => i.title === renamed);
  assert(found, "a visitor cannot see the published idea");
  await visitor.goto(`${WEB}/ideas/${found.id}`);
  await visible(visitor.getByRole("heading", { level: 1, name: renamed }));
  const text = await visitor.locator("main").innerText();
  assert(text.indexOf("Open the doors") > -1 && text.indexOf("Open the doors") < text.indexOf("Test the market"), "the roadmap is not in the saved order");
});

await check("7. Unpublish hides it again", async () => {
  await page.getByRole("button", { name: `Unpublish ${renamed}` }).click();
  await visible(page.getByRole("status").filter({ hasText: "Idea unpublished" }));
  assert((await publicList(renamed)).length === 0, "still visible to visitors after unpublishing");
});

console.log("\nPager on the public ideas list");
await check("8. a search with 22 results shows page 1 of 2 with 20 ideas, Next shows the last 2, Previous returns", async () => {
  await visitor.goto(`${WEB}/ideas`);
  await visitor.getByLabel("Search ideas").fill(pagerPrefix);
  // Wait for the search to take effect: the unfiltered list also has two pages, but not exactly 22 ideas.
  await visible(visitor.getByText(/Page 1 of 2 · 22 ideas/));
  await visitor.waitForFunction(() => document.querySelectorAll("a[href^='/ideas/']").length === 20);
  await visitor.getByRole("button", { name: "Next" }).click();
  await visible(visitor.getByText(/Page 2 of 2/));
  await visitor.waitForFunction(() => document.querySelectorAll("a[href^='/ideas/']").length === 2);
  assert(await visitor.getByRole("button", { name: "Next" }).isDisabled(), "Next is enabled on the last page");
  await visitor.getByRole("button", { name: "Previous" }).click();
  await visible(visitor.getByText(/Page 1 of 2/));
  assert(await visitor.getByRole("button", { name: "Previous" }).isDisabled(), "Previous is enabled on the first page");
});

await check("9. changing the search while on page 2 goes back to page 1", async () => {
  await visitor.getByRole("button", { name: "Next" }).click();
  await visible(visitor.getByText(/Page 2 of 2/));
  await visitor.getByLabel("Search ideas").fill(`${pagerPrefix} 01`);
  await visible(visitor.getByText(/Page 1 of 1/));
  await visitor.waitForFunction(() => document.querySelectorAll("a[href^='/ideas/']").length === 1);
});

await check("10. the admin list pages too, and still shows the draft on the page it belongs to", async () => {
  await page.goto(`${WEB}/admin/ideas`);
  await visible(page.getByText(/Page 1 of \d+/));
  const total = Number((await page.getByText(/Page 1 of \d+ · \d+ ideas/).innerText()).match(/· (\d+) ideas/)[1]);
  assert(total >= 23, `expected at least 23 ideas in the admin list, saw ${total}`);
  await page.getByRole("button", { name: "Next" }).click();
  await visible(page.getByText(/Page 2 of \d+/));
  await page.getByRole("button", { name: "Previous" }).click();
  await visible(page.getByText(/Page 1 of \d+/));
});

await check("11. deleting an idea (after the confirmation) removes it from the admin list", async () => {
  await page.goto(`${WEB}/admin/ideas`);
  const card = page.locator(".receipt-card", { has: page.locator("h3", { hasText: renamed }) });
  // The renamed idea is unpublished, so look for it among drafts: it is the newest, so it is on page 1.
  await visible(card.getByText("Draft", { exact: true }));
  await card.getByRole("button", { name: "Delete" }).click();
  await card.getByRole("button", { name: "Yes, delete" }).click();
  await visible(page.getByRole("status").filter({ hasText: "Business idea deleted." }));
  assert((await adminList(renamed)).length === 0, "the idea still exists");
});

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
failed.forEach((f) => console.log(` - FAILED: ${f.name}\n     ${f.err}`));
console.log(`console errors: ${consoleErrors.length}`);
consoleErrors.forEach((e) => console.log("   " + e));
process.exit(failed.length || consoleErrors.length ? 1 : 0);
