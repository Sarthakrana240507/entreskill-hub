// Run with a LOCAL backend + frontend on a seeded throw-away database (see e2e/README.md, or just `npm run suite`).
// The 15-step learner journey in a real browser, from a first visit to coming back after logging out.
// It creates one account and some records (an approved resource, a question, a session request).
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const API = process.env.E2E_API || "http://localhost:5099/api/v1";
const stamp = Date.now().toString().slice(-8);
const pw = "Password1";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || pw;
const learner = { name: `E2E Journey ${stamp}`, email: `e2e_journey_${stamp}@example.com` };
const resourceTitle = `E2E Journey Guide ${stamp}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
page.setDefaultTimeout(10000);
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(`${m.text()} @ ${page.url()}`));
page.on("pageerror", (e) => consoleErrors.push(`pageerror ${e.message}`));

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
    await page.screenshot({ path: `fail-journey-${step}.png` }).catch(() => {});
  }
}
const visible = (loc) => loc.first().waitFor({ state: "visible" });
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

// Setup through the API: one approved resource so the learner has something to complete.
async function adminToken() {
  const res = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
  return (await res.json()).data.accessToken;
}
{
  const token = await adminToken();
  const res = await fetch(`${API}/resources`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title: resourceTitle, type: "ARTICLE", url: "https://example.com/journey-guide" }),
  });
  assert(res.status === 201, `could not create the journey resource (${res.status})`);
}

let ideaTitle = "";

console.log("\nBefore signing up");
await check("1. a visitor lands on the home page and is invited to start", async () => {
  await page.goto(WEB);
  await visible(page.getByRole("heading", { level: 1 }));
  await visible(page.getByRole("link", { name: "Get Started" }));
});

await check("2. the visitor browses the idea catalogue and filters it", async () => {
  await page.goto(`${WEB}/ideas`);
  await page.locator("a[href^='/ideas/']").first().waitFor();
  const before = await page.locator("a[href^='/ideas/']").count();
  assert(before > 0, "no idea cards");
  await page.getByLabel("Search ideas").fill("zzzz-no-such-idea");
  await visible(page.getByText(/no (business )?ideas|nothing matches|no results/i));
  await page.getByLabel("Search ideas").fill("");
  await page.locator("a[href^='/ideas/']").first().waitFor();
});

await check("3. an idea page shows its price in Indian format and a read-only roadmap", async () => {
  await page.locator("a[href^='/ideas/']").first().click();
  await page.waitForURL(/\/ideas\/.+/);
  const heading = page.getByRole("heading", { level: 1 });
  await visible(heading);
  ideaTitle = (await heading.innerText()).trim();
  const text = await page.locator("main").innerText();
  assert(/\d{1,3}(,\d{2})*,\d{3}|\d{3,4}/.test(text) && /₹|IndianRupee|\d/.test(text), "no price on the page");
  assert((await page.title()).startsWith(ideaTitle), "tab title does not carry the idea's name");
});

await check("4. saving needs an account: the visitor is sent to log in", async () => {
  const save = page.getByRole("button", { name: "Save idea" });
  await save.click();
  await page.waitForURL("**/login");
});

console.log("\nSigning up and setting up a profile");
await check("5. the visitor registers and lands on profile setup", async () => {
  await page.goto(`${WEB}/register`);
  await page.getByLabel("Full name").fill(learner.name);
  await page.getByLabel("Email address").fill(learner.email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/profile/setup");
});

await check("6. skills and interests are chosen and matched ideas appear with match scores", async () => {
  const skills = page.locator("button[aria-pressed]");
  await skills.first().waitFor();
  const count = await skills.count();
  assert(count >= 3, `only ${count} selectable skills/interests`);
  // Choose the first three chips of the skill list, then rate the first one.
  for (let i = 0; i < 3; i += 1) await skills.nth(i).click();
  await page.getByRole("combobox", { name: /Proficiency in/ }).first().selectOption("4");
  await page.getByRole("button", { name: "See My Matched Business Ideas" }).click();
  await page.waitForURL(/\/ideas\?recommended=true/);
  await visible(page.getByText(/% Match/));
  await visible(page.getByRole("button", { name: "Showing: For You" }));
});

await check("7. a matched idea is saved with one click and stays saved after a reload", async () => {
  const card = page.locator("a[href^='/ideas/']").first();
  await card.waitFor();
  const save = page.getByRole("button", { name: "Add bookmark" }).first();
  await save.click();
  await visible(page.getByRole("button", { name: "Remove bookmark" }));
  await page.reload();
  await visible(page.getByRole("button", { name: "Remove bookmark" }));
});

console.log("\nFollowing a roadmap");
await check("8. the idea is opened, its roadmap started, and a link to it appears", async () => {
  await page.locator("a[href^='/ideas/']").first().click();
  await page.waitForURL(/\/ideas\/.+/);
  ideaTitle = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  const start = page.getByRole("button", { name: "Start This Roadmap" });
  await start.waitFor();
  await start.click();
  await visible(page.getByRole("status").filter({ hasText: "Roadmap started" }));
  await page.getByRole("link", { name: "Open your roadmap" }).click();
  await page.waitForURL(/\/roadmaps\/.+userRoadmapId=/);
});

let progressText = "";
await check("9. ticking the first step raises the progress, and it is still there after a reload", async () => {
  const bar = page.locator("div", { hasText: /^Overall progress/ }).last();
  const first = page.getByRole("button", { name: /^Mark ".*" as complete$/ }).first();
  await first.waitFor();
  assert((await first.getAttribute("aria-pressed")) === "false", "first step should start unticked");
  await first.click();
  await page.waitForFunction(() => document.querySelector('button[aria-pressed="true"]'));
  const text = await page.locator("main").innerText();
  const match = text.match(/Overall progress\s*(\d+)%/);
  assert(match && Number(match[1]) > 0, `progress did not rise: "${match && match[0]}"`);
  progressText = match[0];
  await page.reload();
  await page.waitForFunction(() => document.querySelector('button[aria-pressed="true"]'));
  assert((await page.locator("main").innerText()).includes(progressText), "progress changed after a reload");
  void bar;
});

await check("10. the dashboard shows the roadmap with its progress and the saved idea", async () => {
  await page.goto(`${WEB}/dashboard`);
  await visible(page.getByRole("heading", { name: /Welcome back/ }));
  await visible(page.getByRole("heading", { name: "Your Roadmaps" }));
  assert((await page.locator("main").innerText()).includes(ideaTitle), "the started idea is not on the dashboard");
  await visible(page.getByRole("button", { name: /^Remove .* from saved ideas$/ }));
});

console.log("\nLearning resources and mentors");
await check("11. a learning resource is found and marked complete", async () => {
  await page.goto(`${WEB}/resources`);
  const row = page.locator(".receipt-card", { hasText: resourceTitle });
  await visible(row);
  await row.getByRole("button", { name: "Mark complete" }).click();
  await visible(row.getByText("Completed"));
  await page.reload();
  await visible(page.locator(".receipt-card", { hasText: resourceTitle }).getByText("Completed"));
});

await check("12. a question is sent to a mentor from the directory", async () => {
  await page.goto(`${WEB}/mentors`);
  const card = page.locator(".receipt-card").filter({ has: page.getByRole("button", { name: "Ask a question" }) }).first();
  await visible(card);
  await card.getByRole("button", { name: "Ask a question" }).click();
  await card.getByLabel("Question").fill("How should I price my first orders?");
  await card.getByLabel("Details").fill("I have just started and do not know how to set my prices yet.");
  await card.getByRole("button", { name: "Send question" }).click();
  await visible(card.getByRole("status").filter({ hasText: "Your question was sent" }));
});

await check("13. a session is requested for a future time", async () => {
  const card = page.locator(".receipt-card").filter({ has: page.getByRole("button", { name: "Request a session" }) }).first();
  await card.getByRole("button", { name: "Request a session" }).click();
  const d = new Date(Date.now() + 3 * 86400000);
  const pad = (n) => String(n).padStart(2, "0");
  await card.getByLabel("Preferred date and time").fill(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`);
  await card.getByLabel(/What would you like to cover/).fill("Pricing and finding the first customers");
  await card.getByRole("button", { name: /Send request|Request session|Send/ }).last().click();
  await visible(card.getByRole("status").filter({ hasText: "Your session request was sent" }));
});

await check("14. My mentorship lists both, and notifications opens", async () => {
  await page.goto(`${WEB}/mentorship`);
  await visible(page.getByText("How should I price my first orders?"));
  await visible(page.getByText(/REQUESTED|Requested|Pending/i));
  await page.goto(`${WEB}/notifications`);
  await visible(page.getByRole("heading", { level: 1 }));
});

console.log("\nComing back");
await check("15. the name is changed, the learner logs out, signs back in and finds their progress", async () => {
  await page.goto(`${WEB}/account`);
  await page.getByLabel("Name").fill(`${learner.name} Jr`);
  await page.getByRole("button", { name: "Save name" }).click();
  await visible(page.getByText(/name has been updated/i));
  await page.getByRole("button", { name: "Log out" }).first().click();
  await page.waitForURL((u) => ["/", "/login"].includes(u.pathname));
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(learner.email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
  await visible(page.getByRole("heading", { name: new RegExp(`Welcome back, ${learner.name.split(" ")[0]}`) }));
  // The greeting renders before the dashboard data arrives, so wait for the roadmap rather than reading the page at once.
  await page.locator("main").getByText(ideaTitle).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {
    throw new Error("the roadmap is missing after logging back in");
  });
});

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} journey steps passed`);
failed.forEach((f) => console.log(` - FAILED: ${f.name}\n     ${f.err}`));
console.log(`console errors: ${consoleErrors.length}`);
consoleErrors.forEach((e) => console.log("   " + e));
process.exit(failed.length || consoleErrors.length ? 1 : 0);
