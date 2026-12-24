// Run with a LOCAL backend + frontend only (see e2e/README.md): it registers accounts and writes data.
// Phase 6 browser run: the admin dashboard and management screens, driven by real USER and ADMIN sessions.
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const API = process.env.E2E_API || "http://localhost:5099/api/v1";
const stamp = Date.now().toString().slice(-8);
const pw = "Password1";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || pw;
const learner = { name: `E2E Reporter ${stamp}`, email: `e2e_reporter_${stamp}@example.com` };
const target = { name: `E2E Target ${stamp}`, email: `e2e_target_${stamp}@example.com` };
const resourceTitle = `E2E Reportable ${stamp}`;
const feedbackSubject = `E2E feedback ${stamp}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const results = [];
const consoleErrors = [];
let step = 0;

async function newActor(label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(`[${label}] ${m.text()} @ ${page.url()}`));
  page.on("pageerror", (e) => consoleErrors.push(`[${label}] pageerror ${e.message}`));
  return page;
}

async function check(name, fn, page) {
  step += 1;
  try {
    const outcome = await fn();
    if (outcome === "skip") {
      results.push({ ok: true, skipped: true, name });
      console.log(`  skip ${String(step).padStart(2)}. ${name}`);
      return;
    }
    results.push({ ok: true, name });
    console.log(`  ok   ${String(step).padStart(2)}. ${name}`);
  } catch (e) {
    results.push({ ok: false, name, err: e.message.split("\n")[0] });
    console.log(`  FAIL ${String(step).padStart(2)}. ${name}\n         ${e.message.split("\n")[0]}`);
    if (page) await page.screenshot({ path: `fail-${step}.png` }).catch(() => {});
  }
}

const visible = (loc) => loc.first().waitFor({ state: "visible" });
const card = (page, text) => page.locator(".receipt-card", { hasText: text });

async function register(page, who) {
  await page.goto(`${WEB}/register`);
  await page.getByLabel("Full name").fill(who.name);
  await page.getByLabel("Email address").fill(who.email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/profile/setup");
}
async function login(page, email, password = pw) {
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

const L = await newActor("learner");
const L2 = await newActor("target");
const A = await newActor("admin");

console.log("\nSetup: two learners and an admin session");
await check("learner and the soon-to-be-reported learner register; admin signs in", async () => {
  await register(L, learner);
  await register(L2, target);
  await login(A, adminEmail, adminPassword);
  await A.waitForURL("**/admin");
}, A);

console.log("\nPeople can send feedback and file reports");
await check("a learner sends feedback with a rating", async () => {
  await L.goto(`${WEB}/feedback`);
  await L.getByLabel("Subject").fill(feedbackSubject);
  await L.getByLabel("Your feedback").fill("The roadmaps are clear and the mentors are helpful.");
  await L.getByRole("radio", { name: "4 stars" }).click();
  await L.getByRole("button", { name: "Send feedback" }).click();
  await visible(L.getByRole("heading", { name: "Thank you!" }));
}, L);

await check("the admin adds a resource and the learner reports it; reporting twice is refused", async () => {
  await A.goto(`${WEB}/admin/resources`);
  await A.getByLabel("Title").fill(resourceTitle);
  await A.getByLabel("Link").fill("https://example.com/e2e-reportable");
  await A.getByRole("button", { name: "Add resource" }).click();
  await visible(A.getByText("published straight away"));

  await L.goto(`${WEB}/resources`);
  const row = card(L, resourceTitle);
  await visible(row);
  await row.getByRole("button", { name: /^Report/ }).click();
  await row.getByLabel(/What is wrong with/).fill("This link points to something unrelated to the title.");
  await row.getByRole("button", { name: "Send report" }).click();
  await visible(row.getByText("An admin will review your report."));

  await L.reload();
  const again = card(L, resourceTitle);
  await again.getByRole("button", { name: /^Report/ }).click();
  await again.getByLabel(/What is wrong with/).fill("Reporting this a second time while the first is open.");
  await again.getByRole("button", { name: "Send report" }).click();
  await visible(again.getByText(/already reported this/));
}, L);

await check("a mentor can be reported from the directory (when one is listed)", async () => {
  await L.goto(`${WEB}/mentors`);
  await L.getByRole("heading", { name: "Find a Mentor" }).waitFor();
  const reportButtons = L.getByRole("button", { name: /^Report/ });
  await L.waitForTimeout(800);
  if ((await reportButtons.count()) === 0) return "skip";
  await reportButtons.first().click();
  await L.getByLabel(/What is wrong with/).fill("This mentor profile contains misleading claims.");
  await L.getByRole("button", { name: "Send report" }).click();
  await visible(L.getByText("An admin will review your report."));
}, L);

console.log("\nOverview");
await check("every overview figure equals what the API reports", async () => {
  const login = await A.request.post(`${API}/auth/login`, { data: { email: adminEmail, password: adminPassword } });
  const token = (await login.json()).data.accessToken;
  const d = (await (await A.request.get(`${API}/admin/dashboard`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
  await A.goto(`${WEB}/admin`);
  await visible(A.getByText("Accounts", { exact: true }));
  const value = async (label) => (await A.locator(".receipt-card", { has: A.getByText(label, { exact: true }) }).locator("p.font-mono").first().textContent()).trim();
  const expectEq = async (label, expected) => {
    const got = await value(label);
    if (got !== String(expected)) throw new Error(`${label}: page shows ${got}, API says ${expected}`);
  };
  await expectEq("Accounts", d.totalUsers);
  await expectEq("Approved mentors", d.totalMentors);
  await expectEq("Mentor applications waiting", d.pendingMentors);
  await expectEq("Open reports", d.openReports);
  await expectEq("Published ideas", d.publishedIdeas);
  await expectEq("Content awaiting approval", d.pendingResources);
  await expectEq("Feedback received", d.feedbackCount);
  await expectEq("Roadmaps started", d.totalRoadmapsStarted);
  await expectEq("In progress", d.roadmapsInProgress);
  await expectEq("Completed", d.totalRoadmapsCompleted);
  await expectEq("Completion rate", `${d.roadmapCompletionRate}%`);
  if (d.openReports < 1) throw new Error("expected at least the report filed above");
}, A);

await check("the open-reports card leads to the reports page", async () => {
  await A.goto(`${WEB}/admin`);
  await A.getByRole("link", { name: /Open reports/ }).click();
  await A.waitForURL("**/admin/reports");
}, A);

console.log("\nReports");
await check("the open tab shows the report with the reporter and the reported item's name", async () => {
  await visible(A.getByRole("tab", { name: /^Open/ }));
  const c = card(A, resourceTitle);
  await visible(c);
  await visible(c.getByText(new RegExp(`Filed by ${learner.name}`)));
  await visible(c.getByText("This link points to something unrelated to the title."));
}, A);

await check("start review moves it to In review; resolving asks for an optional note and records it", async () => {
  await card(A, resourceTitle).getByRole("button", { name: "Start review" }).click();
  await card(A, resourceTitle).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: /^In review/ }).click();
  await visible(card(A, resourceTitle));
  await card(A, resourceTitle).getByRole("button", { name: "Resolve" }).click();
  await A.getByLabel("What was done? (optional)").fill("Link replaced with the right one.");
  await A.getByRole("button", { name: "Mark resolved" }).click();
  await card(A, resourceTitle).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: /^Resolved/ }).click();
  await visible(card(A, resourceTitle).getByText(/Resolved on .*Link replaced with the right one\./));
}, A);

await check("a closed report can be filed again by the same person", async () => {
  await L.goto(`${WEB}/resources`);
  const row = card(L, resourceTitle);
  await row.getByRole("button", { name: /^Report/ }).click();
  await row.getByLabel(/What is wrong with/).fill("The link is broken again after the earlier fix.");
  await row.getByRole("button", { name: "Send report" }).click();
  await visible(row.getByText("An admin will review your report."));
  await A.goto(`${WEB}/admin/reports`);
  await visible(card(A, resourceTitle).getByText("The link is broken again after the earlier fix."));
  await card(A, resourceTitle).getByRole("button", { name: "Dismiss" }).click();
  await A.getByRole("button", { name: "Dismiss report" }).click();
  await card(A, resourceTitle).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: /^Dismissed/ }).click();
  await visible(card(A, resourceTitle).getByText(/Dismissed on/));
}, A);

console.log("\nFeedback");
await check("the feedback page lists the submission with its stars and author, and the rating filter works", async () => {
  await A.goto(`${WEB}/admin/feedback`);
  const c = card(A, feedbackSubject);
  await visible(c);
  await visible(c.getByRole("img", { name: "4 out of 5" }));
  await visible(c.getByText(new RegExp(learner.email)));
  await A.getByLabel("Filter by rating").selectOption("4");
  await visible(card(A, feedbackSubject));
  await A.getByLabel("Filter by rating").selectOption("2");
  await A.waitForTimeout(500);
  if ((await A.getByText(feedbackSubject).count()) !== 0) throw new Error("a 4-star item shows under the 2-star filter");
}, A);

console.log("\nUsers");
await check("the role filter and search narrow the list; the admin's own row has no working Deactivate", async () => {
  await A.goto(`${WEB}/admin/users`);
  await A.getByLabel("Filter by role").selectOption("ADMIN");
  const adminRow = A.locator("tr", { hasText: adminEmail });
  await visible(adminRow);
  await visible(adminRow.getByText("(you)"));
  if (!(await adminRow.getByRole("button", { name: "Deactivate" }).isDisabled())) throw new Error("own Deactivate is enabled");
  await A.getByLabel("Filter by role").selectOption("USER");
  await A.waitForTimeout(600);
  if ((await A.locator("tr", { hasText: adminEmail }).count()) !== 0) throw new Error("admin shown under Learners");
  await A.getByLabel("Search users").fill(target.email);
  // the list reloads after a short debounce; wait for it to settle on exactly the one match
  await A.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await visible(A.locator("tr", { hasText: target.email }));
}, A);

await check("the list paginates (when there are more than 20 users)", async () => {
  await A.goto(`${WEB}/admin/users`);
  await A.locator("tbody tr").first().waitFor();
  const prev = A.getByRole("button", { name: "Previous" });
  if ((await prev.count()) === 0 || (await A.getByText(/Page 1 of 1 ·/).count()) > 0) return "skip";
  if (!(await prev.isDisabled())) throw new Error("Previous enabled on the first page");
  await A.getByRole("button", { name: "Next" }).click();
  await visible(A.getByText(/^Page 2 of/));
  const rows = await A.locator("tbody tr").count();
  if (rows < 1 || rows > 20) throw new Error(`page 2 shows ${rows} rows`);
  await prev.click();
  await visible(A.getByText(/^Page 1 of/));
}, A);

await check("deactivating needs a confirmation, locks the user out, and can be undone", async () => {
  await A.getByLabel("Search users").fill(target.email);
  const row = A.locator("tr", { hasText: target.email });
  await visible(row);
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Keep" }).click(); // backing out changes nothing
  await visible(row.getByText("Active"));
  await row.getByRole("button", { name: "Deactivate" }).click();
  await row.getByRole("button", { name: "Yes, deactivate" }).click();
  await visible(row.getByText("Disabled"));

  const blocked = await L2.request.post(`${API}/auth/login`, { data: { email: target.email, password: pw } });
  if (blocked.status() !== 403 && blocked.status() !== 401) throw new Error(`deactivated user could log in (${blocked.status()})`);

  await row.getByRole("button", { name: "Activate" }).click();
  await visible(row.getByText("Active"));
  const ok = await L2.request.post(`${API}/auth/login`, { data: { email: target.email, password: pw } });
  if (ok.status() !== 200) throw new Error(`reactivated user cannot log in (${ok.status()})`);
}, A);

console.log("\nAudit log");
await check("the audit log shows who did what to which item and when, including this run's actions", async () => {
  await A.goto(`${WEB}/admin/audit`);
  await visible(A.getByRole("heading", { name: "Audit Log" }));
  const deactivate = A.locator("tr", { hasText: "Deactivate user" }).filter({ hasText: target.name });
  await visible(deactivate);
  await visible(deactivate.getByText(adminEmail));
  await visible(deactivate.getByText(new RegExp(String(new Date().getFullYear()))));
}, A);

await check("filtering by action narrows every row, and the report entry carries the resolution note", async () => {
  await A.getByLabel("Action").selectOption({ label: "Report resolved" });
  await A.waitForTimeout(600);
  const rows = A.locator("tbody tr");
  if ((await rows.count()) < 1) throw new Error("no rows for Report resolved");
  for (const t of await rows.allTextContents()) if (!t.includes("Report resolved")) throw new Error("row outside the filter");
  await visible(A.locator("tr", { hasText: "Note: Link replaced with the right one." }));
}, A);

await check("a deleted item keeps its name in the log with a '(since deleted)' marker", async () => {
  await A.goto(`${WEB}/admin/resources`);
  await A.getByRole("tab", { name: "Approved" }).click();
  const row = card(A, resourceTitle);
  await visible(row);
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await row.waitFor({ state: "detached" });
  await A.goto(`${WEB}/admin/audit`);
  await A.getByLabel("Action").selectOption({ label: "Resource deleted" });
  const deleted = A.locator("tr", { hasText: resourceTitle }).first();
  await visible(deleted);
  await visible(deleted.getByText("(since deleted)"));
}, A);

await check("the date filter works, wrong date order is explained, and Clear filters resets", async () => {
  await A.getByLabel("Action").selectOption("");
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  await A.getByLabel("From", { exact: true }).fill(tomorrow);
  await visible(A.getByText("No entries match these filters."));
  await A.getByLabel("To", { exact: true }).fill("2020-01-01");
  await visible(A.getByText("The start date must not be after the end date."));
  await A.getByRole("button", { name: "Clear filters" }).click();
  await A.locator("tbody tr").first().waitFor();
}, A);

await check("the audit log pages forward when there is more than one page", async () => {
  await A.goto(`${WEB}/admin/audit`);
  await A.locator("tbody tr").first().waitFor();
  if ((await A.getByText(/^Page 1 of 1 ·/).count()) > 0) return "skip";
  await A.getByRole("button", { name: "Next" }).click();
  await visible(A.getByText(/^Page 2 of/));
  await A.locator("tbody tr").first().waitFor();
}, A);

console.log("\nOverview shows recent activity; non-admins are kept out");
await check("recent admin activity on the overview matches the newest audit entries", async () => {
  await A.goto(`${WEB}/admin`);
  const recent = A.getByRole("heading", { name: "Recent admin activity" }).locator("xpath=ancestor::section[1]");
  await visible(recent.getByText(/Resource deleted/));
  await recent.getByRole("link", { name: "View full audit log" }).click();
  await A.waitForURL("**/admin/audit");
}, A);

await check("a learner is redirected away from every admin page", async () => {
  for (const path of ["/admin", "/admin/audit", "/admin/feedback", "/admin/reports", "/admin/users"]) {
    await L.goto(`${WEB}${path}`);
    await L.waitForURL(`${WEB}/`);
  }
}, L);

await browser.close();

const failed = results.filter((r) => !r.ok);
const skipped = results.filter((r) => r.skipped);
console.log(`\n${results.length - failed.length - skipped.length}/${results.length - skipped.length} checks passed${skipped.length ? `, ${skipped.length} skipped (not applicable to this database)` : ""}`);
failed.forEach((f) => console.log(` - FAILED: ${f.name}\n     ${f.err}`));
console.log(`console errors: ${consoleErrors.length} (the 409 on /resources is the deliberate duplicate-report check)`);
consoleErrors.forEach((e) => console.log("   " + e));
process.exit(failed.length ? 1 : 0);
