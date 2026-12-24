// Run with a LOCAL backend + frontend seeded with the demo accounts (see e2e/README.md).
// Responsive and accessibility sweep: every page, as every role, at phone and desktop width.
// Read-only (it logs in and browses; it never submits a form).
//
//   node ux-audit.mjs            report findings, exit 1 if there are any
//   node ux-audit.mjs --report   report findings, always exit 0
import { chromium } from "playwright-core";

const WEB = process.env.E2E_WEB || "http://localhost:3099";
const API = process.env.E2E_API || "http://localhost:5099/api/v1";
const pw = process.env.E2E_DEMO_PASSWORD || "Password1";
const reportOnly = process.argv.includes("--report");

const ACCOUNTS = {
  learner: process.env.E2E_USER_EMAIL || "user@entreskillhub.com",
  mentor: process.env.E2E_MENTOR_EMAIL || "mentor@entreskillhub.com",
  admin: process.env.E2E_ADMIN_EMAIL || "admin@entreskillhub.com",
};
const VIEWPORTS = { phone: { width: 375, height: 812 }, desktop: { width: 1280, height: 800 } };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });

async function sessionFor(role) {
  const ctx = await browser.newContext();
  if (role === "anon") return ctx;
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Email address").fill(ACCOUNTS[role]);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.close();
  return ctx;
}

async function firstIdeaId() {
  const res = await fetch(`${API}/ideas?limit=1`);
  const body = await res.json();
  return body.data.ideas[0]?.id;
}
async function firstRoadmapFor(email) {
  const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: pw }) });
  const token = (await login.json()).data.accessToken;
  const res = await fetch(`${API}/roadmaps/progress/mine`, { headers: { Authorization: `Bearer ${token}` } });
  return (await res.json()).data.userRoadmaps?.[0]?.roadmapId;
}

const ideaId = await firstIdeaId();
const roadmapId = await firstRoadmapFor(ACCOUNTS.learner);

const PUBLIC = ["/", "/ideas", ideaId && `/ideas/${ideaId}`, "/mentors", "/resources", "/login", "/register", "/no-such-page"].filter(Boolean);
const ROUTES = {
  anon: PUBLIC,
  learner: ["/dashboard", "/profile/setup", "/mentorship", "/notifications", "/account", "/feedback", "/mentors/apply", roadmapId && `/roadmaps/${roadmapId}`, "/ideas", "/mentors", "/resources"].filter(Boolean),
  mentor: ["/mentors/dashboard", "/mentors/apply", "/mentors", "/resources"],
  admin: ["/admin", "/admin/users", "/admin/mentors", "/admin/resources", "/admin/ideas", "/admin/reports", "/admin/feedback", "/admin/audit"],
};

/** Runs inside the page. Returns a list of problems found in the rendered DOM. */
function inspectPage({ isPhone }) {
  const problems = [];
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const describe = (el) => {
    const text = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}> "${text}"`;
  };
  const nameOf = (el) => {
    const aria = el.getAttribute("aria-label");
    if (aria && aria.trim()) return aria.trim();
    const by = el.getAttribute("aria-labelledby");
    if (by) {
      const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ").trim();
      if (t) return t;
    }
    if (el.labels && el.labels.length) return [...el.labels].map((l) => l.textContent).join(" ").trim();
    const text = (el.innerText || el.textContent || "").trim();
    if (text) return text;
    const img = el.querySelector("img[alt]");
    if (img && img.alt.trim()) return img.alt.trim();
    return (el.getAttribute("title") || "").trim();
  };

  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) {
    const wide = [...document.querySelectorAll("body *")].filter((e) => visible(e) && e.getBoundingClientRect().right > doc.clientWidth + 1 && !e.closest(".overflow-x-auto"));
    problems.push(`horizontal scroll (page ${doc.scrollWidth}px wide in a ${doc.clientWidth}px viewport). Widest: ${wide.slice(0, 3).map(describe).join("; ") || "unknown"}`);
  }

  const h1 = document.querySelectorAll("h1").length;
  if (h1 !== 1) problems.push(`${h1} <h1> elements (expected exactly 1)`);
  if (location.pathname !== "/" && (!document.title || document.title === "EntreSkill Hub — Turn Your Skill Into a Business")) problems.push("page title is the generic site title");

  for (const el of document.querySelectorAll("a[href], button, [role=tab], [role=radio], summary")) {
    if (!visible(el) || el.closest(".sr-only")) continue;
    if (!nameOf(el)) problems.push(`control without an accessible name: ${describe(el)}`);
  }
  for (const el of document.querySelectorAll("input:not([type=hidden]), select, textarea")) {
    if (!visible(el)) continue;
    if (!nameOf(el)) problems.push(`form field without a label: ${describe(el)}`);
  }
  for (const img of document.querySelectorAll("img")) if (visible(img) && !img.hasAttribute("alt")) problems.push("image without alt text");

  for (const a of document.querySelectorAll("a[href='#'], a:not([href])")) if (visible(a)) problems.push(`link that goes nowhere: ${describe(a)}`);

  if (isPhone) {
    const small = [...document.querySelectorAll("button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, [role=tab]")]
      .filter((e) => visible(e) && !e.closest(".sr-only"))
      .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 32 || r.width < 32; });
    for (const el of small) problems.push(`tap target under 32px: ${describe(el)} (${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)})`);
  }
  return problems;
}

const findings = [];
let pages = 0;

for (const role of Object.keys(ROUTES)) {
  const ctx = await sessionFor(role);
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    for (const route of ROUTES[role]) {
      const page = await ctx.newPage();
      await page.setViewportSize(vp);
      const consoleErrors = [];
      const failedCalls = [];
      page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
      page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
      page.on("response", (r) => r.url().includes("/api/v1/") && r.status() >= 400 && failedCalls.push(`${r.status()} ${r.request().method()} ${r.url().replace(/.*\/api\/v1/, "")}`));
      await page.goto(`${WEB}${route}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      pages += 1;
      const problems = await page.evaluate(inspectPage, { isPhone: vpName === "phone" });
      for (const f of failedCalls) problems.push(`API call failed on load: ${f}`);
      for (const c of consoleErrors) if (!/Failed to load resource/.test(c) || !route.includes("no-such-page")) problems.push(`console error: ${c.slice(0, 120)}`);
      if (problems.length) findings.push({ role, vp: vpName, route, problems: [...new Set(problems)] });
      await page.close();
    }
  }
  await ctx.close();
}
await browser.close();

// Group identical problems across pages so the report is readable.
const byProblem = new Map();
for (const f of findings) for (const p of f.problems) {
  const key = p.replace(/\(\d+x\d+\)/, "").replace(/page \d+px wide/, "page wide");
  if (!byProblem.has(key)) byProblem.set(key, []);
  byProblem.get(key).push(`${f.role}:${f.vp}:${f.route}`);
}
console.log(`\nChecked ${pages} page views (${Object.keys(ROUTES).length} roles x 2 widths).`);
if (byProblem.size === 0) console.log("No findings.");
for (const [problem, where] of [...byProblem.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const shown = where.slice(0, 4).join(", ") + (where.length > 4 ? `, … (${where.length} page views)` : "");
  console.log(`\n- ${problem}\n    ${shown}`);
}
console.log(`\n${byProblem.size} distinct finding${byProblem.size === 1 ? "" : "s"}.`);
process.exit(findings.length && !reportOnly ? 1 : 0);
