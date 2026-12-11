// Draws the profile's stats, trophies and contribution graph as SVG images,
// in the same colours as marceldeluca.se. Runs every night in GitHub Actions.
// Locally:  GITHUB_TOKEN=$(gh auth token) node scripts/build-stats.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.PROFILE_USER || "DelucaGit";
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error("GITHUB_TOKEN is missing");
const OUT = new URL("../assets/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// ---------- Data ----------
const query = `query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, first: 100) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { contributionCount date weekday } }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-stats" },
  body: JSON.stringify({ query, variables: { login: USER } }),
});
const json = await res.json();
if (json.errors) throw new Error(JSON.stringify(json.errors));
const u = json.data.user;
const cc = u.contributionsCollection;

const langs = new Map();
for (const r of u.repositories.nodes)
  for (const e of r.languages.edges) {
    const l = langs.get(e.node.name) || { size: 0, color: e.node.color || "#888" };
    l.size += e.size;
    langs.set(e.node.name, l);
  }
const langTotal = [...langs.values()].reduce((a, b) => a + b.size, 0) || 1;
const topLangs = [...langs.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 6)
  .map(([name, l]) => ({ name, color: l.color, pct: (l.size / langTotal) * 100 }));

const stats = {
  contributions: cc.contributionCalendar.totalContributions,
  commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
  prs: u.pullRequests.totalCount,
  issues: u.issues.totalCount,
  repos: u.repositories.totalCount,
  stars: u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0),
  followers: u.followers.totalCount,
  languages: langs.size,
};
const weeks = cc.contributionCalendar.weeks;

// ---------- Look ----------
const THEMES = {
  light: { bg: "#f7f6f2", card: "#f0efe9", card2: "#e6e4dc", ink: "#201f1a", mut: "#6a685e", faint: "#b3b1a6", line: "rgba(32,31,26,0.11)", accent: "#c63c00", ok: "#1f8a4c" },
  dark: { bg: "#141310", card: "#1c1b17", card2: "#26251f", ink: "#edece6", mut: "#a3a195", faint: "#5d5b52", line: "rgba(237,236,230,0.12)", accent: "#ff8552", ok: "#4cc27f" },
};
const SANS = `'Google Sans Flex','Google Sans','Helvetica Neue',Helvetica,Arial,sans-serif`;
const MONO = `'Geist Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
const fmt = (n) => n.toLocaleString("en-US");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const frame = (t, W, H, label, body, extraStyle = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
  <style>
    text { font-family: ${SANS}; } .mono { font-family: ${MONO}; }
    .ink { fill: ${t.ink}; } .mut { fill: ${t.mut}; } .acc { fill: ${t.accent}; }
    .rise { opacity: 0; animation: rise .5s ease-out forwards; }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    ${extraStyle}
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; opacity: 1 !important; } }
  </style>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="24" fill="${t.card}" stroke="${t.line}"/>
  ${body}
</svg>`;

// ---------- Stats + languages ----------
function statsCard(t) {
  const W = 1200, H = 330;
  const rows = [
    ["Contributions this year", stats.contributions],
    ["Commits this year", stats.commits],
    ["Pull requests", stats.prs],
    ["Issues", stats.issues],
    ["Public repositories", stats.repos],
    ["Stars earned", stats.stars],
  ];
  const left = rows.map(([k, v], i) => {
    const y = 112 + i * 34;
    return `<g class="rise" style="animation-delay:${i * 0.08}s">
      <text x="48" y="${y}" class="mut" font-size="16">${k}</text>
      <text x="500" y="${y}" text-anchor="end" class="mono ink" font-size="17">${fmt(v)}</text>
      <line x1="48" y1="${y + 12}" x2="500" y2="${y + 12}" stroke="${t.line}"/></g>`;
  }).join("");

  const bx = 600, bw = 552;
  let acc = 0;
  const bar = topLangs.map((l) => {
    const w = (l.pct / 100) * bw;
    const r = `<rect x="${bx + acc}" y="96" width="${Math.max(w - 2, 0)}" height="12" fill="${l.color}"/>`;
    acc += w;
    return r;
  }).join("");
  const legend = topLangs.map((l, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = bx + col * 290, y = 160 + row * 40;
    return `<g class="rise" style="animation-delay:${0.2 + i * 0.08}s">
      <circle cx="${x + 6}" cy="${y - 5}" r="6" fill="${l.color}"/>
      <text x="${x + 22}" y="${y}" class="ink" font-size="16">${esc(l.name)}</text>
      <text x="${x + 262}" y="${y}" text-anchor="end" class="mono mut" font-size="14">${l.pct.toFixed(1)}%</text></g>`;
  }).join("");

  return frame(t, W, H, `GitHub stats for ${USER}`, `
    <text x="48" y="62" class="ink" font-size="24" font-weight="500">GitHub stats</text>
    ${left}
    <line x1="552" y1="48" x2="552" y2="${H - 48}" stroke="${t.line}"/>
    <text x="${bx}" y="62" class="ink" font-size="24" font-weight="500">Most used languages</text>
    <clipPath id="bar"><rect x="${bx}" y="96" width="${bw}" height="12" rx="6"/></clipPath>
    <rect x="${bx}" y="96" width="${bw}" height="12" rx="6" fill="${t.card2}"/>
    <g clip-path="url(#bar)">${bar}</g>
    ${legend}`);
}

// ---------- Contribution graph ----------
function contribCard(t) {
  const W = 1200, cell = 16, gap = 4, step = cell + gap;
  const gx = 84, gy = 118;
  const H = gy + 7 * step + 64;
  const max = Math.max(1, ...weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount)));
  const level = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const op = [0, 0.3, 0.5, 0.75, 1];
  const months = [];
  const cells = weeks.map((w, wi) => w.contributionDays.map((d) => {
    const lv = level(d.contributionCount);
    if (d.weekday === 0 && d.date.slice(8) <= "07") months.push([wi, new Date(d.date).toLocaleString("en-US", { month: "short", timeZone: "UTC" })]);
    const fill = lv ? `fill="${t.accent}" fill-opacity="${op[lv]}"` : `fill="${t.card2}"`;
    return `<rect class="c" style="animation-delay:${(wi * 0.012).toFixed(3)}s" x="${gx + wi * step}" y="${gy + d.weekday * step}" width="${cell}" height="${cell}" rx="4" ${fill}><title>${d.contributionCount} on ${d.date}</title></rect>`;
  }).join("")).join("");
  const monthLabels = months.map(([wi, m]) => `<text x="${gx + wi * step}" y="${gy - 12}" class="mut" font-size="13">${m}</text>`).join("");
  const days = [[1, "Mon"], [3, "Wed"], [5, "Fri"]].map(([d, n]) => `<text x="${gx - 12}" y="${gy + d * step + 12}" text-anchor="end" class="mut" font-size="12">${n}</text>`).join("");
  const ly = gy + 7 * step + 30;
  const legend = op.map((o, i) => `<rect x="${W - 48 - (5 - i) * 22}" y="${ly - 13}" width="16" height="16" rx="4" ${i ? `fill="${t.accent}" fill-opacity="${o}"` : `fill="${t.card2}"`}/>`).join("");
  const streak = (() => {
    const days = weeks.flatMap((w) => w.contributionDays);
    let best = 0, cur = 0;
    for (const d of days) { cur = d.contributionCount ? cur + 1 : 0; best = Math.max(best, cur); }
    return best;
  })();
  return frame(t, W, H, `${fmt(stats.contributions)} contributions in the last year`, `
    <text x="48" y="62" class="ink" font-size="24" font-weight="500">${fmt(stats.contributions)} contributions in the last year</text>
    <text x="${W - 48}" y="62" text-anchor="end" class="mut" font-size="15">Longest streak: <tspan class="mono ink">${streak} days</tspan></text>
    ${monthLabels}${days}${cells}
    <text x="${gx}" y="${ly}" class="mut" font-size="13">Updated every night by GitHub Actions</text>
    <text x="${W - 48 - 5 * 22 - 10}" y="${ly}" text-anchor="end" class="mut" font-size="13">Less</text>
    ${legend}
    <text x="${W - 48 + 6}" y="${ly}" class="mut" font-size="13">More</text>`,
    `.c { opacity: 0; animation: rise .4s ease-out forwards; }`);
}

// ---------- Trophies ----------
const RANKS = ["C", "B", "A", "AA", "AAA", "S"];
function rank(v, steps) { let r = -1; steps.forEach((s, i) => { if (v >= s) r = i; }); return r; }
function trophiesCard(t) {
  const list = [
    ["Commits", stats.commits, [1, 50, 200, 500, 1000, 2000]],
    ["Contributions", stats.contributions, [1, 100, 300, 800, 1500, 3000]],
    ["Repositories", stats.repos, [1, 5, 10, 20, 30, 50]],
    ["MultiLanguage", stats.languages, [1, 3, 5, 7, 9, 11]],
    ["Pull requests", stats.prs, [1, 10, 50, 100, 200, 500]],
    ["Issues", stats.issues, [1, 10, 50, 100, 200, 500]],
    ["Stars", stats.stars, [1, 5, 10, 30, 50, 100]],
    ["Followers", stats.followers, [1, 5, 10, 20, 50, 100]],
  ];
  const W = 1200, tw = 128, tg = 12, H = 252;
  const x0 = (W - (list.length * tw + (list.length - 1) * tg)) / 2;
  const items = list.map(([name, v, steps], i) => {
    const r = rank(v, steps);
    const x = x0 + i * (tw + tg), cx = x + tw / 2;
    const col = r >= 4 ? t.accent : r >= 2 ? t.ink : r >= 0 ? t.mut : t.faint;
    const next = r < steps.length - 1 ? `next ${RANKS[r + 1]}: ${fmt(steps[r + 1])}` : "max rank";
    const pct = r < steps.length - 1 ? Math.min(1, v / steps[r + 1]) : 1;
    return `<g class="rise" style="animation-delay:${i * 0.07}s">
      <rect x="${x}" y="84" width="${tw}" height="140" rx="16" fill="${t.bg}" stroke="${t.line}"/>
      <path d="M${cx - 18} 104 h36 v12 a18 18 0 0 1 -36 0 z" fill="${col}"/>
      <path d="M${cx - 18} 108 h-8 a8 8 0 0 0 8 12 M${cx + 18} 108 h8 a8 8 0 0 1 -8 12" fill="none" stroke="${col}" stroke-width="3"/>
      <rect x="${cx - 3}" y="134" width="6" height="8" fill="${col}"/>
      <rect x="${cx - 12}" y="142" width="24" height="5" rx="2" fill="${col}"/>
      <text x="${cx}" y="172" text-anchor="middle" class="mono" font-size="15" font-weight="600" fill="${col}">${r >= 0 ? RANKS[r] : "–"}</text>
      <text x="${cx}" y="192" text-anchor="middle" class="ink" font-size="13.5">${name}</text>
      <rect x="${x + 16}" y="204" width="${tw - 32}" height="4" rx="2" fill="${t.card2}"/>
      <rect x="${x + 16}" y="204" width="${(tw - 32) * pct}" height="4" rx="2" fill="${t.accent}"/>
      <title>${name}: ${fmt(v)} (${next})</title></g>`;
  }).join("");
  return frame(t, W, H, `GitHub trophies for ${USER}`, `
    <text x="48" y="58" class="ink" font-size="24" font-weight="500">GitHub trophies</text>
    <text x="${W - 48}" y="58" text-anchor="end" class="mut" font-size="14">Ranks C · B · A · AA · AAA · S</text>
    ${items}`);
}

for (const [name, t] of Object.entries(THEMES)) {
  writeFileSync(new URL(`stats-${name}.svg`, OUT), statsCard(t));
  writeFileSync(new URL(`contributions-${name}.svg`, OUT), contribCard(t));
  writeFileSync(new URL(`trophies-${name}.svg`, OUT), trophiesCard(t));
}
console.log("Built stats for", USER, stats);
