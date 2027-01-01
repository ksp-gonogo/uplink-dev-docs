/**
 * Holds the built site to how a deprecated entry is shown. What is deprecated
 * is read from the packed packages and the contract's XML doc file, then three
 * things are checked on every built page:
 *
 * - every deprecated entry has a "Deprecated" box directly under its heading,
 *   with its own text, or for a member the mark on its table row
 * - nothing that is not deprecated links to a deprecated entry. A deprecated
 *   section, a marked row and the "Deprecated" table of a list in
 *   `INVENTORIES` may
 * - no box or mark sits on anything that is not deprecated
 *
 * Before grading the site it grades planted pages, and fails as BLIND unless
 * it finds every fault planted in them and none in the clean one.
 *
 *   node scripts/check-deprecations.mjs   # after `vitepress build docs`
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { docsBase } from "./base.mjs";
import { entryPointsOf } from "./page-coverage.mjs";
import { NOT_FOR_AUTHORS, UNPAGED_EXPORTS } from "./page-coverage-debt.mjs";
import { CONTRACT_DLL } from "./reference/install.mjs";
import { loadPackage } from "./reference/typescript.mjs";
import { pageOf } from "./symbol-links.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = resolve(ROOT, "docs");
const DIST = resolve(DOCS, ".vitepress/dist");
const BASE = docsBase().replace(/\/$/, "");

/** The lists that name every entry, so name the deprecated ones too, in a boxed "Deprecated" table. */
const INVENTORIES = ["/reference/client/topics"];
const INVENTORY_HEADING = "deprecated";
const TOPIC_MAP = "TopicPayloadMap.";

const decode = (html) =>
  html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** The words of some HTML or doc text, so the two can be compared. */
const words = (text) => decode(text.replace(/<[^>]*>/g, "")).replace(/[`​]/g, "").replace(/\s+/g, " ").trim();
const plain = (parts) => words(parts.map((p) => p.text.replace(/</g, "&lt;")).join(""));

/* ------------------------------------------------------------------ *
 * What the packages mark deprecated.
 * ------------------------------------------------------------------ */

/** One deprecated entry: its anchor, its words, which pages it is on and whether it is a member. */
function entry(lang, name, text, member) {
  return { lang, name, text, member };
}

async function typescriptEntries() {
  const { npm } = JSON.parse(readFileSync(resolve(ROOT, "reference/artifacts.json"), "utf8"));
  const found = new Map();
  const tagOf = (reflection) => {
    // An attribute inherited from another package is not an entry of ours.
    if (/node_modules\/(?!@ksp-gonogo\/)/.test(reflection.sources?.[0]?.fileName ?? "")) return undefined;
    const comments = [reflection.comment, ...(reflection.signatures ?? []).map((s) => s.comment)];
    return comments.flatMap((c) => c?.blockTags ?? []).find((t) => t.tag === "@deprecated");
  };
  for (const { package: name, entry: path, specifier } of entryPointsOf(Object.keys(npm))) {
    if (specifier in NOT_FOR_AUTHORS) continue;
    for (const symbol of (await loadPackage(name, path)).children ?? []) {
      const tag = tagOf(symbol);
      if (tag) found.set(symbol.name, entry("ts", symbol.name, plain(tag.content), false));
      for (const member of symbol.children ?? []) {
        const memberTag = tagOf(member);
        const id = `${symbol.name}.${member.name}`;
        if (memberTag) found.set(id, entry("ts", id, plain(memberTag.content), true));
      }
    }
  }
  const unpaged = new Set(UNPAGED_EXPORTS.flatMap((u) => u.names));
  return [...found.values()].filter((e) => !unpaged.has(e.name));
}

function contractEntries() {
  const xml = readFileSync(CONTRACT_DLL.replace(/\.dll$/, ".xml"), "utf8");
  return [...xml.matchAll(/<member name="([TPFM]):Sitrep\.Contract\.([^"(]+)[^"]*">([\s\S]*?)<\/member>/g)].flatMap(
    ([, kind, id, doc]) => {
      const text = /<deprecated>([\s\S]*?)<\/deprecated>/.exec(doc)?.[1];
      if (text === undefined) return [];
      const named = text.replace(/<see(?:also)?\s+(?:cref|langword)="(?:[TPFM]:)?(?:Sitrep\.Contract\.)?([^"]+)"\s*\/>/g, "$1");
      return [entry("cs", id.replace(/`+\d+/g, ""), words(named), kind !== "T")];
    },
  );
}

/* ------------------------------------------------------------------ *
 * One built page.
 * ------------------------------------------------------------------ */

const TOKEN = new RegExp(
  [
    /<h([1-6])\b[^>]*?\sid="([^"]*)"[^>]*>[\s\S]*?<\/h\1>/.source,
    /<div class="warning custom-block[^"]*"><p class="custom-block-title[^"]*">Deprecated<\/p>([\s\S]*?)<\/div>/.source,
    /<tr\b[^>]*>([\s\S]*?)<\/tr>/.source,
    /(<a\b[^>]*>)/.source,
  ].join("|"),
  "g",
);

/**
 * Walks a page's article in order. Returns its faults, and the entries it
 * showed as deprecated, as `lang name`.
 */
function grade(page, html, entries) {
  const lang = page.startsWith("/reference/mod") ? "cs" : "ts";
  const byName = new Map(entries.filter((e) => e.lang === lang).map((e) => [e.name, e]));
  const deprecatedAt = (path) => (path.startsWith("/reference/mod") ? "cs" : "ts");
  const isTarget = (path, anchor) => entries.some((e) => e.lang === deprecatedAt(path) && e.name === anchor);
  const faults = [];
  const shown = new Set();
  const open = [];
  let heading = null;
  let wholeType = null;
  const article = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
  const inDeprecated = () =>
    open.some((s) => s.boxed && s.level > 1) || (heading?.level === 1 && heading.boxed) || (wholeType !== null && heading?.id.startsWith(`${wholeType}.`));

  const closeHeading = () => {
    if (heading && byName.has(heading.id) && !heading.boxed) faults.push(`#${heading.id} is deprecated and has no box directly under its heading`);
  };

  const link = (tag, row) => {
    const href = /\shref="([^"]+)"/.exec(tag)?.[1];
    if (!href || tag.includes('class="header-anchor"') || !(href.startsWith("#") || href.startsWith(`${BASE}/reference/`))) return;
    const [path, anchor] = href.startsWith("#") ? [page, href.slice(1)] : href.slice(BASE.length).split("#");
    if (anchor && isTarget(pageOf(path), decodeURIComponent(anchor)) && !row && !inDeprecated()) {
      faults.push(`#${heading?.id ?? ""} is not deprecated and links to ${path}#${anchor}`);
    }
  };

  for (const match of article.matchAll(TOKEN)) {
    const [all, level, id, box, row, anchorTag] = match;
    if (level) {
      closeHeading();
      while (open.length > 0 && open[open.length - 1].level >= Number(level)) open.pop();
      const after = article.slice(match.index + all.length).trimStart();
      heading = { level: Number(level), id, boxed: after.startsWith('<div class="warning custom-block') && /^<div[^>]*><p[^>]*>Deprecated</.test(after) };
      open.push(heading);
      if (heading.level === 1) wholeType = heading.boxed ? heading.id : null;
    } else if (box !== undefined) {
      const inventory = heading?.id === INVENTORY_HEADING && INVENTORIES.includes(page);
      const own = heading && byName.get(heading.id);
      const before = article.slice(0, match.index).trimEnd();
      const directly = /<\/h[1-6]>$/.test(before);
      if (!heading?.boxed || !directly) faults.push(`a box under #${heading?.id ?? ""} is not directly under a heading`);
      else if (own) {
        if (words(box) !== own.text) faults.push(`#${own.name}'s box does not hold its own text: ${words(box)}`);
        else shown.add(`${lang} ${own.name}`);
      } else if (!inventory && !entries.some((e) => words(box) === e.text && heading.level === 1)) {
        faults.push(`#${heading.id} has a box and is not deprecated`);
      }
      for (const [tag] of box.matchAll(/<a\b[^>]*>/g)) link(tag, true);
    } else if (row !== undefined) {
      const marked = row.includes('class="deprecated-mark"');
      const memberId = /class="member" id="([^"]+)"/.exec(row)?.[1];
      const first = words((/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/.exec(row)?.[1] ?? "").replace(/<span class="deprecated-mark">[\s\S]*?<\/span>/, ""));
      const key = memberId ?? first;
      const named = [...byName.values()].find(
        (e) => e.member && (e.name === key || (!memberId && !e.name.startsWith(TOPIC_MAP) && e.name.endsWith(`.${key}`))),
      );
      const topic = !memberId && byName.get(`${TOPIC_MAP}${key}`);
      const listed = topic && heading?.id === INVENTORY_HEADING;
      if (topic && !listed && INVENTORIES.includes(page) && /<code>[^<]*\./.test(row)) {
        faults.push(`the Topic ${key} is listed outside the "Deprecated" table`);
      }
      if (named && !marked) faults.push(`the row for ${named.name} carries no mark`);
      if (marked && !named && !topic) faults.push(`a row marked deprecated names ${key}, which is not`);
      if (named && marked) shown.add(`${lang} ${named.name}`);
      if (listed) shown.add(`${lang} ${topic.name}`).add(`listed ${topic.name}`);
      for (const [tag] of row.matchAll(/<a\b[^>]*>/g)) link(tag, marked);
    } else if (anchorTag) link(anchorTag, false);
  }
  closeHeading();
  return { faults, shown };
}

/* ------------------------------------------------------------------ *
 * Planted pages.
 * ------------------------------------------------------------------ */

const plantedBox = (text) => `<div class="warning custom-block"><p class="custom-block-title">Deprecated</p><p>${text}</p></div>`;
const plantedHeading = (level, id) => `<h${level} id="${id}">${id}</h${level}>`;
const PLANTED_ENTRIES = [
  entry("ts", "old", "Use new.", false),
  entry("ts", "Box.gone", "No longer read.", true),
  entry("ts", `${TOPIC_MAP}a.old`, "Read a.new.", true),
];
const toOld = `<a href="${BASE}/reference/client/x#old">old</a>`;
const PLANTED = [
  ["no box", "/reference/client/x", plantedHeading(3, "old"), /#old is deprecated and has no box/],
  ["box further down", "/reference/client/x", `${plantedHeading(3, "old")}<p>x</p>${plantedBox("Use new.")}`, /not directly under/],
  ["wrong text", "/reference/client/x", `${plantedHeading(3, "old")}${plantedBox("Other.")}`, /does not hold its own text/],
  ["link in", "/reference/client/x", `${plantedHeading(3, "live")}<p>${toOld}</p>`, /links to/],
  ["link in a row", "/reference/client/x", `${plantedHeading(3, "live")}<table><tr><td>${toOld}</td></tr></table>`, /links to/],
  ["box on a live entry", "/reference/client/x", `${plantedHeading(3, "live")}${plantedBox("Use new.")}`, /has a box and is not deprecated/],
  ["no mark", "/reference/client/x", '<table><tr><td><code class="member" id="Box.gone">gone</code></td></tr></table>', /carries no mark/],
  ["mark on a live row", "/reference/client/x", '<table><tr><td><code class="member" id="Box.kept">kept</code><span class="deprecated-mark">Deprecated</span></td></tr></table>', /which is not/],
  ["Topic in its old place", INVENTORIES[0], `${plantedHeading(2, "a")}<table><tr><td><code>a.old</code></td></tr></table>`, /outside the "Deprecated" table/],
];
const CLEAN = `${plantedHeading(3, "old")}${plantedBox("Use <code>new</code>.")}<p>${toOld}</p><table><tr><td><code class="member" id="Box.gone">gone</code><span class="deprecated-mark">Deprecated</span> ${toOld}</td></tr></table>`;

function blind() {
  const gradeMain = (page, body) => grade(page, `<main>${body}</main>`, PLANTED_ENTRIES);
  const missed = PLANTED.filter(([, page, body, want]) => !gradeMain(page, body).faults.some((f) => want.test(f))).map(([name]) => name);
  const clean = gradeMain("/reference/client/x", CLEAN).faults;
  return [...missed, ...clean.map((f) => `a fault on the clean page (${f})`)];
}

/* ------------------------------------------------------------------ */

function markdownFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    if (item.name.startsWith(".") || item.name === "node_modules") return [];
    const full = resolve(dir, item.name);
    if (item.isDirectory()) return markdownFiles(full);
    return item.name.endsWith(".md") ? [full] : [];
  });
}

const unseen = blind();
if (unseen.length > 0) {
  console.error(`BLIND: ${unseen.join(", ")}. Fix the check before trusting it.`);
  process.exit(1);
}
if (!existsSync(DIST)) {
  console.error(`${relative(ROOT, DIST)} does not exist. Run \`vitepress build docs\` first.`);
  process.exit(1);
}

const entries = [...(await typescriptEntries()), ...contractEntries()];
const faults = [];
const shown = new Set();
for (const file of markdownFiles(DOCS)) {
  const built = resolve(DIST, relative(DOCS, file).replace(/\.md$/, ".html"));
  if (!existsSync(built)) continue;
  const page = pageOf(`/${relative(DOCS, file).replace(/\.md$/, "")}`);
  const result = grade(page, readFileSync(built, "utf8"), entries);
  for (const key of result.shown) shown.add(key);
  for (const fault of result.faults) faults.push(`${relative(DIST, built)}: ${fault}`);
}
for (const e of entries) {
  if (!shown.has(`${e.lang} ${e.name}`)) faults.push(`${e.name} (${e.lang}) is deprecated and no page shows it so`);
  if (e.name.startsWith(TOPIC_MAP) && !shown.has(`listed ${e.name}`)) {
    faults.push(`${e.name} is not in the Topic list's "Deprecated" table`);
  }
}
if (faults.length > 0) {
  console.error(`Deprecated entries: ${faults.length} fault${faults.length === 1 ? "" : "s"}\n  ${faults.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `Deprecated entries: ${entries.length} (${entries.map((e) => `${e.lang} ${e.name}`).join(", ")}), each boxed or marked, none linked from anything live (planted faults found: ${PLANTED.length}).`,
);
