// Run with a LOCAL backend + frontend only (see e2e/README.md): it registers an account and writes data.
// Phase 7 browser run: the interaction fixes (bookmarks, roadmap start link, confirmations, keyboard,
// phone menu, page titles, currency format). The broad responsive/accessibility sweep is ux-audit.mjs.
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const API = process.env.E2E_API || "http://localhost:5099/api/v1";
const stamp = Date.now().toString().slice(-8);
const pw = "Password1";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || pw;
const learner = { name: `E2E Learner ${stamp}`, email: `e2e_ux_${stamp}@example.com` };
const ideaTitle = `E2E Idea ${stamp}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const results = [];
const consoleErrors = [];
let step = 0;

async function newActor(label, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(`[${label}] ${m.text()} @ ${page.url()}`));
  page.on("pageerror", (e) => consoleErrors.push(`[${label}] pageerror ${e.message}`));
  return page;
}
async function check(name, fn, page) {
  step += 1;
  try {
    await fn();
    results.push({ ok: true, name });
    console.log(`  ok   ${String(step).padStart(2)}. ${name}`);
  } catch (e) {
    results.push({ ok: false, name, err: e.message.split("\n")[0] });
    console.log(`  FAIL ${String(step).padStart(2)}. ${name}\n         ${e.message.split("\n")[0]}`);
    if (page) await page.screenshot({ path: `fail-${step}.png` }).catch(() => {});
  }
}
const visible = (loc) => loc.first().waitFor({ state: "visible" });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

async function login(page, email, password = pw) {
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}
async function apiToken(email, password) {
  const res = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  return (await res.json()).data.accessToken;
}

const L = await newActor("learner");
const A = await newActor("admin");
const P = await newActor("phone", { width: 375, height: 812 });
const V = await newActor("visitor");

console.log("\nSetup");
await check("learner registers and admin signs in", async () => {
  await L.goto(`${WEB}/register`);
  await L.getByLabel("Full name").fill(learner.name);
  await L.getByLabel("Email address").fill(learner.email);
  await L.getByLabel("Password").fill(pw);
  await L.getByRole("button", { name: "Create account" }).click();
  await L.waitForURL("**/profile/setup");
  await login(A, adminEmail, adminPassword);
  await A.waitForURL("**/admin");
}, L);

// An idea to work with, created through the admin screen so the delete confirmation can be tested end to end.
console.log("\nAdmin: deleting an idea needs a confirmation");
await check("a new idea can be created and appears in the list", async () => {
  await A.goto(`${WEB}/admin/ideas`);
  await A.getByRole("button", { name: "+ New Idea" }).click();
  await A.getByLabel("Title").fill(ideaTitle);
  await A.getByLabel("Summary (short)").fill("A short summary for the UX check.");
  await A.getByLabel("Category").fill("E2E");
  await A.getByLabel("Full description").fill("A longer description that is certainly more than fifty characters long, for validation.");
  await A.getByLabel("Min cost (₹)").fill("150000");
  await A.getByLabel("Max cost (₹)").fill("250000");
  await A.getByLabel(/Published/).check(); // new ideas are drafts unless this is ticked
  await A.getByRole("button", { name: "Create idea" }).click();
  await visible(A.getByText("Business idea created."));
  await visible(A.getByRole("heading", { name: ideaTitle }));
}, A);

await check("Delete asks first, Keep retains the idea, confirming removes it", async () => {
  const row = A.locator(".receipt-card", { hasText: ideaTitle });
  await row.getByRole("button", { name: "Delete" }).click();
  await visible(row.getByRole("button", { name: "Yes, delete" }));
  await row.getByRole("button", { name: "Keep" }).click();
  await visible(row.getByRole("button", { name: "Delete" }));
  assert(await A.getByRole("heading", { name: ideaTitle }).count() === 1, "idea vanished after Cancel");
}, A);

console.log("\nIdea detail for a learner");
let ideaUrl = "";
await check("the idea page shows Indian-format prices, a Save button and a page title", async () => {
  const token = await apiToken(adminEmail, adminPassword);
  const res = await fetch(`${API}/ideas?search=${encodeURIComponent(ideaTitle)}`, { headers: { Authorization: `Bearer ${token}` } });
  const idea = (await res.json()).data.ideas.find((i) => i.title === ideaTitle);
  assert(idea, "created idea not found through the API");
  ideaUrl = `${WEB}/ideas/${idea.id}`;
  await L.goto(ideaUrl);
  await visible(L.getByRole("heading", { level: 1, name: ideaTitle }));
  const text = await L.locator("main").innerText();
  assert(/1,50,000/.test(text) && /2,50,000/.test(text), "costs are not grouped the Indian way (1,50,000 / 2,50,000)");
  assert((await L.title()).startsWith(ideaTitle), `tab title is "${await L.title()}"`);
  await visible(L.getByRole("button", { name: "Save idea" }));
}, L);

await check("Save idea toggles, survives a reload, and shows on the dashboard", async () => {
  await L.getByRole("button", { name: "Save idea" }).click();
  await visible(L.getByRole("button", { name: "Saved" }));
  await L.reload();
  await visible(L.getByRole("button", { name: "Saved" }));
  assert((await L.getByRole("button", { name: "Saved" }).getAttribute("aria-pressed")) === "true", "aria-pressed not true");
  await L.goto(`${WEB}/dashboard`);
  await visible(L.getByRole("link", { name: new RegExp(ideaTitle) }));
}, L);

await check("a saved idea can be removed from the dashboard", async () => {
  await L.getByRole("button", { name: `Remove ${ideaTitle} from saved ideas` }).click();
  await L.getByRole("link", { name: new RegExp(ideaTitle) }).waitFor({ state: "detached" });
  await L.reload();
  await visible(L.getByText(/No bookmarks yet/));
}, L);

await check("a visitor who is signed out is sent to log in when saving", async () => {
  await V.goto(ideaUrl);
  await visible(V.getByRole("button", { name: "Save idea" }));
  await V.getByRole("button", { name: "Save idea" }).click();
  await V.waitForURL("**/login");
}, V);

console.log("\nRoadmaps");
await check("an idea without a roadmap shows no Start button (and no dead controls)", async () => {
  await L.goto(ideaUrl);
  await visible(L.getByRole("heading", { level: 1, name: ideaTitle }));
  assert(await L.getByRole("button", { name: "Start This Roadmap" }).count() === 0, "Start button shown without a roadmap");
}, L);

await check("starting a seeded roadmap links straight to it; steps toggle with a pressed state and are saved once", async () => {
  const res = await fetch(`${API}/ideas?limit=100`);
  const ideas = (await res.json()).data.ideas;
  let target = null;
  for (const i of ideas) {
    const d = await (await fetch(`${API}/ideas/${i.id}`)).json();
    if (d.data.idea.roadmap?.steps?.length) { target = d.data.idea; break; }
  }
  assert(target, "no seeded idea with a roadmap");
  await L.goto(`${WEB}/ideas/${target.id}`);
  const start = L.getByRole("button", { name: "Start This Roadmap" });
  await start.click();
  await visible(L.getByRole("status").filter({ hasText: "Roadmap started" }));
  await L.getByRole("link", { name: "Open your roadmap" }).click();
  await L.waitForURL(/\/roadmaps\/.+userRoadmapId=/);
  const first = L.getByRole("button", { name: /^Mark ".*" as complete$/ }).first();
  await visible(first);
  assert((await first.getAttribute("aria-pressed")) === "false", "step should start unpressed");
  await first.click();
  await L.getByRole("button", { name: /^Mark ".*" as complete$/ }).first().waitFor();
  await L.waitForFunction(() => document.querySelector('button[aria-pressed="true"]'));
  await L.reload();
  await L.waitForFunction(() => document.querySelector('button[aria-pressed="true"]'));
  assert((await L.title()).includes("roadmap"), `roadmap tab title is "${await L.title()}"`);
}, L);

await check("an unknown roadmap id gives a helpful message with a way out", async () => {
  await L.goto(`${WEB}/roadmaps/does-not-exist`);
  await visible(L.getByRole("heading", { name: "Roadmap not started yet" }));
  await visible(L.getByRole("link", { name: "Browse business ideas" }));
}, L);

console.log("\nMentor application page does not hammer the API");
await check("an approved mentor opening /mentors/apply triggers a bounded number of requests", async () => {
  const M = await newActor("mentor");
  let calls = 0;
  M.on("request", (r) => r.url().includes("/api/v1/") && (calls += 1));
  await login(M, "mentor@entreskillhub.com");
  await M.waitForURL("**/mentors/dashboard");
  calls = 0;
  await M.goto(`${WEB}/mentors/apply`);
  await M.waitForTimeout(2500);
  assert(calls < 15, `${calls} API requests in 2.5 seconds (render loop?)`);
}, null);

console.log("\nKeyboard, titles and the phone menu");
await check("the first Tab stop is a skip link that moves focus to the main content", async () => {
  await V.goto(`${WEB}/ideas`);
  await V.keyboard.press("Tab");
  const link = V.getByRole("link", { name: "Skip to main content" });
  await link.waitFor({ state: "visible" });
  await V.keyboard.press("Enter");
  const focusedId = await V.evaluate(() => document.activeElement?.id);
  assert(focusedId === "main", `focus is on "${focusedId}", not #main`);
}, V);

await check("pages carry their own titles", async () => {
  for (const [path, expected] of [["/ideas", "Business ideas"], ["/mentors", "Mentors"], ["/resources", "Learning resources"], ["/login", "Log in"], ["/not-a-real-page", "Page not found"]]) {
    await V.goto(`${WEB}${path}`);
    await V.waitForLoadState("domcontentloaded");
    const t = await V.title();
    assert(t.startsWith(expected), `${path} title is "${t}", expected to start with "${expected}"`);
  }
}, V);

await check("phone menu: opens, names its button, closes on Escape and when a link is used", async () => {
  await P.goto(`${WEB}/`);
  const open = P.getByRole("button", { name: "Open menu" });
  await open.click();
  assert((await P.getByRole("button", { name: "Close menu" }).getAttribute("aria-expanded")) === "true", "aria-expanded not true");
  await visible(P.getByRole("navigation", { name: "Mobile" }));
  await P.keyboard.press("Escape");
  await P.getByRole("navigation", { name: "Mobile" }).waitFor({ state: "detached" });
  await P.getByRole("button", { name: "Open menu" }).click();
  await P.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Mentors" }).click();
  await P.waitForURL("**/mentors");
  await P.getByRole("navigation", { name: "Mobile" }).waitFor({ state: "detached" });
}, P);

await check("admin pages fit a phone: the section links scroll sideways instead of widening the page", async () => {
  await login(P, adminEmail, adminPassword);
  await P.waitForURL("**/admin");
  for (const path of ["/admin", "/admin/users", "/admin/audit", "/admin/ideas"]) {
    await P.goto(`${WEB}${path}`);
    await P.getByRole("navigation", { name: "Admin sections" }).waitFor();
    await P.waitForTimeout(600);
    const w = await P.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert(w[0] <= w[1] + 1, `${path} is ${w[0]}px wide in a ${w[1]}px viewport`);
  }
}, P);

await check("the admin can still reach every section from a phone", async () => {
  await P.goto(`${WEB}/admin`);
  await P.getByRole("navigation", { name: "Admin sections" }).getByRole("link", { name: "Audit Log" }).click();
  await P.waitForURL("**/admin/audit");
  assert((await P.title()).startsWith("Audit log"), "audit page title");
}, P);

console.log("\nCleanup");
await check("the idea created for this run is deleted through the confirmation", async () => {
  await A.goto(`${WEB}/admin/ideas`);
  const row = A.locator(".receipt-card", { hasText: ideaTitle });
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await visible(A.getByText("Business idea deleted."));
  await A.locator(".receipt-card", { hasText: ideaTitle }).waitFor({ state: "detached" });
}, A);

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
failed.forEach((f) => console.log(` - FAILED: ${f.name}\n     ${f.err}`));
console.log(`console errors: ${consoleErrors.length} (the 404 for /not-a-real-page is the deliberate title check)`);
consoleErrors.forEach((e) => console.log("   " + e));
process.exit(failed.length ? 1 : 0);
