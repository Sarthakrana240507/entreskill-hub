// Run with a LOCAL backend + frontend only (see e2e/README.md): it registers accounts and writes data.
// Phase 5 browser run: USER, MENTOR and ADMIN complete the learning + mentorship workflow in real Chrome.
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const stamp = Date.now().toString().slice(-8);
const pw = "Password1";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || pw;
const learner = { name: `E2E Learner ${stamp}`, email: `e2e_learner_${stamp}@example.com` };
const mentor = { name: `E2E Mentor ${stamp}`, email: `e2e_mentor_${stamp}@example.com` };
const resourceTitle = `E2E Guide ${stamp}`;
const adminResource = `E2E Admin Link ${stamp}`;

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
    await fn();
    results.push({ ok: true, name });
    console.log(`  ok   ${String(step).padStart(2)}. ${name}`);
  } catch (e) {
    results.push({ ok: false, name, err: e.message.split("\n")[0] });
    console.log(`  FAIL ${String(step).padStart(2)}. ${name}\n         ${e.message.split("\n")[0]}`);
    if (page) await page.screenshot({ path: `fail-${step}.png` }).catch(() => {});
  }
}

const expectVisible = (loc) => loc.first().waitFor({ state: "visible" });
const card = (page, text) => page.locator(".receipt-card", { hasText: text });
const bell = (page) => page.getByRole("link", { name: /^Notifications/ });

async function register(page, who, wantsToMentor = false) {
  await page.goto(`${WEB}/register`);
  if (wantsToMentor) await page.getByRole("button", { name: /mentor/i }).first().click();
  await page.getByLabel("Full name").fill(who.name);
  await page.getByLabel("Email address").fill(who.email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Create account" }).click();
}
async function login(page, email, password = pw) {
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

const L = await newActor("learner");
const M = await newActor("mentor");
const A = await newActor("admin");

console.log("\nAccounts and application");
await check("learner registers and sees the account/notification links", async () => {
  await register(L, learner);
  await L.waitForURL("**/profile/setup");
  await expectVisible(L.getByRole("link", { name: "Account" }));
  await expectVisible(bell(L));
}, L);

await check("mentor candidate registers through the mentor path and lands on the application form", async () => {
  await register(M, mentor, true);
  await M.waitForURL("**/mentors/apply");
  await expectVisible(M.getByRole("heading", { name: "Apply to mentor" }));
}, M);

await check("mentor candidate submits an application and sees it as under review", async () => {
  await M.getByLabel("Headline").fill("Boutique owner with ten years of experience");
  await M.getByLabel("Your story").fill("I built a tailoring boutique from one machine into a team of eight over ten years.");
  await M.getByRole("button", { name: /^(Tailoring|Cooking|Baking|Embroidery|Handicrafts|Digital)/ }).first().click().catch(async () => {
    await M.locator("button[aria-pressed]").first().click();
  });
  await M.getByRole("button", { name: "Submit Application" }).click();
  await expectVisible(M.getByRole("heading", { name: "Application submitted" }));
}, M);

console.log("\nAdmin reviews: reason is mandatory");
await check("admin signs in and sees the pending application", async () => {
  await login(A, process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com", adminPassword);
  await A.waitForURL("**/admin");
  await A.goto(`${WEB}/admin/mentors`);
  await expectVisible(card(A, mentor.name));
}, A);

await check("rejecting asks for a reason and stays disabled until one is typed", async () => {
  await card(A, mentor.name).getByRole("button", { name: "Reject" }).click();
  const submit = A.getByRole("button", { name: "Reject application" });
  await expectVisible(submit);
  if (!(await submit.isDisabled())) throw new Error("submit enabled without a reason");
  await A.getByLabel(/Reason for rejecting/).fill("Please describe your experience in more detail.");
  if (await submit.isDisabled()) throw new Error("submit still disabled with a reason");
  await submit.click();
  await card(A, mentor.name).waitFor({ state: "detached" });
}, A);

await check("the rejection appears under the Rejected tab with the reason", async () => {
  await A.getByRole("tab", { name: "Rejected" }).click();
  await expectVisible(card(A, mentor.name).getByText("Please describe your experience in more detail."));
}, A);

console.log("\nRe-apply after rejection and notifications");
await check("mentor candidate sees the reason, a pre-filled form, and re-applies", async () => {
  await M.goto(`${WEB}/mentors/apply`);
  await expectVisible(M.getByText("Your previous application was not approved."));
  await expectVisible(M.getByText("Reason: Please describe your experience in more detail."));
  const headline = M.getByLabel("Headline");
  if ((await headline.inputValue()) !== "Boutique owner with ten years of experience") throw new Error("form not pre-filled");
  await headline.fill("Boutique owner and trainer, ten years of experience");
  await M.getByRole("button", { name: "Submit again" }).click();
  await expectVisible(M.getByRole("heading", { name: "Application submitted" }));
}, M);

await check("the rejection notification shows on the bell and can be marked read in bulk", async () => {
  await M.goto(`${WEB}/notifications`);
  await expectVisible(M.getByText("Mentor application update"));
  const label = await bell(M).getAttribute("aria-label");
  if (!/[1-9]\d* unread/.test(label)) throw new Error(`bell label was "${label}"`);
  await M.getByRole("button", { name: "Mark all as read" }).click();
  await expectVisible(M.getByText("You're all caught up."));
  await M.waitForFunction(() => document.querySelector('a[href="/notifications"]')?.getAttribute("aria-label") === "Notifications");
}, M);

await check("admin approves the second application from the Pending tab", async () => {
  await A.getByRole("tab", { name: "Pending" }).click();
  await expectVisible(card(A, mentor.name));
  await card(A, mentor.name).getByRole("button", { name: "Approve" }).click();
  await card(A, mentor.name).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: "Approved" }).click();
  await expectVisible(card(A, mentor.name));
}, A);

await check("the mentor sees the approval, the role updates without logging in again, and the dashboard opens", async () => {
  await M.goto(`${WEB}/mentors/apply`);
  await expectVisible(M.getByRole("heading", { name: "You're an approved mentor" }));
  await M.getByRole("link", { name: "Open mentor dashboard" }).click();
  await M.waitForURL("**/mentors/dashboard");
  await expectVisible(M.getByRole("heading", { name: "Mentor Dashboard" }));
}, M);

console.log("\nLearner asks, books");
await check("the learner finds the mentor and asks a question", async () => {
  await L.goto(`${WEB}/mentors`);
  const c = card(L, mentor.name);
  await expectVisible(c);
  await c.getByRole("button", { name: "Ask a question" }).click();
  await c.getByLabel("Question").fill("How should I price my first orders?");
  await c.getByLabel("Details").fill("I just started tailoring and do not know how to set prices.");
  await c.getByRole("button", { name: "Send question" }).click();
  await expectVisible(c.getByText(`Your question was sent to ${mentor.name}.`));
}, L);

await check("the learner requests a session for tomorrow", async () => {
  const c = card(L, mentor.name);
  await c.getByRole("button", { name: "Request a session" }).click();
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  d.setHours(10, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, "0");
  await c.getByLabel("Preferred date and time").fill(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`);
  await c.getByLabel(/What would you like to cover/).fill("Pricing and first customers");
  await c.getByRole("button", { name: "Send request" }).click();
  await expectVisible(c.getByText(`Your session request was sent to ${mentor.name}.`));
}, L);

await check("a mentor cannot contact themselves from the directory", async () => {
  await M.goto(`${WEB}/mentors`);
  await expectVisible(card(M, mentor.name).getByText("This is your own mentor profile."));
  if ((await card(M, mentor.name).getByRole("button", { name: "Ask a question" }).count()) !== 0) throw new Error("ask button shown");
}, M);

console.log("\nMentor responds");
await check("the mentor's bell shows the new question and session request", async () => {
  await M.goto(`${WEB}/mentors/dashboard`);
  await M.waitForFunction(() => /[2-9] unread/.test(document.querySelector('a[href="/notifications"]')?.getAttribute("aria-label") || ""));
  await M.goto(`${WEB}/notifications`);
  await expectVisible(M.getByText("New question for you"));
  await expectVisible(M.getByText("New session request"));
}, M);

await check("the dashboard counts the session request and the unanswered question", async () => {
  await M.goto(`${WEB}/mentors/dashboard`);
  await expectVisible(M.getByRole("heading", { name: "Sessions" }));
  await expectVisible(card(M, "Session requests").getByText("1", { exact: true }));
  await expectVisible(card(M, "Unanswered questions").getByText("1", { exact: true }));
}, M);

await check("the mentor answers the question", async () => {
  const q = card(M, "How should I price my first orders?");
  await q.getByRole("textbox").fill("Add up your costs and your time, then add a fair margin.");
  await q.getByRole("button", { name: "Submit Answer" }).click();
  await expectVisible(card(M, "How should I price my first orders?").getByText("Add up your costs and your time, then add a fair margin."));
}, M);

await check("the mentor confirms the session; completing it is blocked until it starts", async () => {
  const s = card(M, learner.name).filter({ hasText: "Pricing and first customers" });
  await s.getByRole("button", { name: "Confirm" }).click();
  await expectVisible(card(M, learner.name).getByText("Confirmed"));
  const complete = card(M, learner.name).getByRole("button", { name: "Mark completed" });
  await expectVisible(complete);
  if (!(await complete.isDisabled())) throw new Error("Mark completed is enabled before the session starts");
}, M);

console.log("\nLearner follows up");
await check("the learner sees the answer and the confirmed session on My mentorship", async () => {
  await L.goto(`${WEB}/mentorship`);
  await expectVisible(L.getByText("Add up your costs and your time, then add a fair margin."));
  await expectVisible(card(L, `Session with ${mentor.name}`).getByText("Confirmed"));
}, L);

await check("the learner's notifications include the answer and the confirmation", async () => {
  await L.goto(`${WEB}/notifications`);
  await expectVisible(L.getByText("Your question was answered"));
  await expectVisible(L.getByText("Session confirmed"));
}, L);

await check("the learner cancels the session with a two-step confirmation", async () => {
  await L.goto(`${WEB}/mentorship`);
  const s = card(L, `Session with ${mentor.name}`);
  await s.getByRole("button", { name: "Cancel session" }).click();
  await expectVisible(s.getByRole("button", { name: "Yes, cancel" }));
  await s.getByRole("button", { name: "Keep" }).click(); // backing out leaves it untouched
  await expectVisible(s.getByRole("button", { name: "Cancel session" }));
  await s.getByRole("button", { name: "Cancel session" }).click();
  await s.getByRole("button", { name: "Yes, cancel" }).click();
  await expectVisible(L.getByRole("heading", { name: "Past sessions" }));
  await expectVisible(card(L, `Session with ${mentor.name}`).getByText("Cancelled"));
}, L);

await check("the mentor is told about the cancellation and sees it under past sessions", async () => {
  await M.goto(`${WEB}/notifications`);
  await expectVisible(M.getByText("Session cancelled"));
  await M.goto(`${WEB}/mentors/dashboard`);
  await M.getByText(/Past sessions \(1\)/).click();
  await expectVisible(card(M, learner.name).getByText("Cancelled"));
}, M);

console.log("\nResources: upload, approve, complete");
await check("the mentor uploads a resource and it is listed as pending", async () => {
  await M.goto(`${WEB}/mentors/dashboard`);
  await M.getByLabel("Title").fill(resourceTitle);
  await M.getByLabel("Link").fill("https://example.com/pricing-guide");
  await M.getByLabel(/Description/).fill("A short guide to pricing handmade goods.");
  await M.getByRole("button", { name: "Add resource" }).click();
  await expectVisible(M.getByText("sent for admin approval"));
  const row = card(M, resourceTitle);
  await expectVisible(row.getByText("Pending"));
}, M);

await check("the pending upload is visible to its mentor on /resources but not to the learner", async () => {
  await M.goto(`${WEB}/resources`);
  await expectVisible(card(M, resourceTitle).getByText("Pending"));
  await L.goto(`${WEB}/resources`);
  await L.getByRole("heading", { name: "Learning Resources" }).waitFor();
  await L.waitForTimeout(600);
  if ((await L.getByText(resourceTitle).count()) !== 0) throw new Error("learner can see a pending resource");
}, L);

await check("the admin approves it from the Awaiting approval tab", async () => {
  await A.goto(`${WEB}/admin/resources`);
  await expectVisible(card(A, resourceTitle));
  await card(A, resourceTitle).getByRole("button", { name: "Approve" }).click();
  await card(A, resourceTitle).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: "Approved" }).click();
  await expectVisible(card(A, resourceTitle));
}, A);

await check("the admin adds a resource directly (auto-published) and deletes it after confirming", async () => {
  await A.getByLabel("Title").fill(adminResource);
  await A.getByLabel("Link").fill("https://example.com/admin-link");
  await A.getByRole("button", { name: "Add resource" }).click();
  await expectVisible(A.getByText("published straight away"));
  await expectVisible(card(A, adminResource).getByText("Approved"));
  const row = card(A, adminResource);
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await row.waitFor({ state: "detached" });
}, A);

await check("the mentor is notified that the resource was approved", async () => {
  await M.goto(`${WEB}/notifications`);
  await expectVisible(M.getByText("Resource approved"));
}, M);

await check("the learner marks the approved resource complete and it stays complete after a reload", async () => {
  await L.goto(`${WEB}/resources`);
  const row = card(L, resourceTitle);
  await expectVisible(row);
  await row.getByRole("button", { name: "Mark complete" }).click();
  await expectVisible(card(L, resourceTitle).getByText("Completed"));
  await L.reload();
  await expectVisible(card(L, resourceTitle).getByText("Completed"));
}, L);

console.log("\nAccount");
await check("the learner renames the account and the new name persists", async () => {
  await L.goto(`${WEB}/account`);
  const save = L.getByRole("button", { name: "Save name" });
  if (!(await save.isDisabled())) throw new Error("Save name enabled with no change");
  await L.getByLabel("Name").fill(`${learner.name} Jr`);
  await save.click();
  await expectVisible(L.getByText("Your name has been updated."));
  await L.reload();
  await L.waitForFunction((n) => document.querySelector("#" + CSS.escape(document.querySelector('label[for]')?.htmlFor || ""))?.value === n || [...document.querySelectorAll("input")].some((i) => i.value === n), `${learner.name} Jr`);
}, L);

await check("a mismatched password confirmation is caught before anything is sent", async () => {
  await L.getByLabel("Current password").fill(pw);
  await L.getByLabel("New password", { exact: true }).fill("Newpass123");
  await L.getByLabel("Confirm new password").fill("Different123");
  await L.getByRole("button", { name: "Change password" }).click();
  await expectVisible(L.getByText("do not match"));
}, L);

await check("changing the password signs the user out, and the new password works", async () => {
  await L.getByLabel("Confirm new password").fill("Newpass123");
  await L.getByRole("button", { name: "Change password" }).click();
  await expectVisible(L.getByText("Password changed."));
  await L.waitForURL("**/login");
  await login(L, learner.email, "Newpass123");
  await L.waitForURL("**/dashboard");
}, L);

console.log("\nSuspension");
await check("the admin suspends the mentor with a reason", async () => {
  await A.goto(`${WEB}/admin/mentors`);
  await A.getByRole("tab", { name: "Approved" }).click();
  await card(A, mentor.name).getByRole("button", { name: "Suspend" }).click();
  await A.getByLabel(/Reason for suspending/).fill("Reported for inappropriate messages.");
  await A.getByRole("button", { name: "Suspend mentor" }).click();
  await card(A, mentor.name).waitFor({ state: "detached" });
  await A.getByRole("tab", { name: "Suspended" }).click();
  await expectVisible(card(A, mentor.name).getByText("Reported for inappropriate messages."));
}, A);

await check("the suspended mentor loses the dashboard and the directory listing", async () => {
  await M.goto(`${WEB}/mentors/dashboard`);
  await M.waitForURL(`${WEB}/`);
  await L.goto(`${WEB}/mentors`);
  await L.getByRole("heading", { name: "Find a Mentor" }).waitFor();
  await L.waitForTimeout(600);
  if ((await L.getByText(mentor.name).count()) !== 0) throw new Error("suspended mentor still listed");
  await M.goto(`${WEB}/mentors/apply`);
  await expectVisible(M.getByRole("heading", { name: "Your mentor profile is suspended" }));
  await expectVisible(M.getByText("Reason: Reported for inappropriate messages."));
}, M);

await check("the admin reinstates the mentor and the dashboard works again", async () => {
  await card(A, mentor.name).getByRole("button", { name: "Reinstate" }).click();
  await card(A, mentor.name).waitFor({ state: "detached" });
  await M.goto(`${WEB}/mentors/dashboard`);
  await expectVisible(M.getByRole("heading", { name: "Mentor Dashboard" }));
}, M);

await check("the other roles are kept out of pages that are not theirs", async () => {
  await L.goto(`${WEB}/mentors/dashboard`);
  await L.waitForURL(`${WEB}/`);
  await L.goto(`${WEB}/admin/mentors`);
  await L.waitForURL(`${WEB}/`);
  await A.goto(`${WEB}/mentorship`);
  await A.waitForURL(`${WEB}/`);
}, L);

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
failed.forEach((f) => console.log(` - FAILED: ${f.name}\n     ${f.err}`));
console.log(`console errors: ${consoleErrors.length}`);
consoleErrors.forEach((e) => console.log("   " + e));
process.exit(failed.length ? 1 : 0);
