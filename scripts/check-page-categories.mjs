/**
 * Holds gonogo's list of reference page categories to the pages here.
 *
 * gonogo fails a commit whose export carries a `@category` its list does not
 * name, which is only worth something while every category the list says has a
 * page does have one. This reads the list out of the gonogo commit the packages
 * were packed from and fails when it names a page that is not here, or leaves
 * out a category that is.
 *
 * A category the list still holds as unpaged may have a page here: the page
 * comes first, and the list follows in a later gonogo commit.
 *
 *   node scripts/check-page-categories.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { carries, PAGES } from "../reference/pages.mjs";
import { gonogoRoot, IN_CI } from "./check-doc-symbols.mjs";
import { ROOT } from "./reference/paths.mjs";

const LIST = "packages/core/src/published-page-categories.json";
/** The first release whose gonogo carries the list. Its candidates may have been cut before it did. */
const LIST_SINCE = "1.1.0";

/** The categories `pages` document, by the specifier each is imported from. */
export function categoriesOf(pages) {
  const bySpecifier = {};
  for (const page of pages) {
    if (page.kind !== "category" && page.kind !== "guide") continue;
    (bySpecifier[page.entry ? `${page.package}/${page.entry}` : page.package] ??= []).push(page.category);
  }
  return bySpecifier;
}

const flat = (bySpecifier) => Object.entries(bySpecifier).flatMap(([specifier, names]) => names.map((name) => `${specifier} @category ${name}`));

/** How gonogo's list and the pages disagree. */
export function categoryFaults(list, paged) {
  const here = new Set(flat(paged));
  const known = new Set([...flat(list.pages), ...flat(list.unpaged)]);
  return [
    ...flat(list.pages).filter((c) => !here.has(c)).map((c) => `${c} is listed as having a page, and no module under reference/pages/ writes one`),
    ...[...here].filter((c) => !known.has(c)).map((c) => `${c} has a page, and gonogo's list does not name it`),
  ];
}

/** Whether packages at `version` must come from a commit that carries the list. */
export const listRequired = (version) => carries(version, LIST_SINCE) && !version.startsWith(`${LIST_SINCE}-`);

function blind() {
  const lost = [];
  const list = { pages: { p: ["Kept", "Lost"] }, unpaged: { p: ["Owed"] } };
  const faults = categoryFaults(list, { p: ["Kept", "Owed", "Unknown"] });
  if (!faults.some((f) => f.startsWith("p @category Lost "))) lost.push("a listed category with no page");
  if (!faults.some((f) => f.startsWith("p @category Unknown "))) lost.push("a page whose category the list does not name");
  if (faults.length > 2) lost.push("(clean) a page the list names, or one it still holds as unpaged, was faulted");
  if (!listRequired("1.1.0") || !listRequired("1.2.0-rc.1") || listRequired("1.0.0") || listRequired("1.1.0-rc.64")) {
    lost.push("which releases must carry the list");
  }
  return lost;
}

/** `LIST` as the commit holds it: its text, null when that commit has none, undefined when the checkout has no such commit. */
function listAt(root, commit) {
  const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (git("cat-file", "-e", `${commit}^{commit}`).status !== 0) return undefined;
  const shown = git("show", `${commit}:${LIST}`);
  return shown.status === 0 ? shown.stdout : null;
}

export function checkPageCategories() {
  const lost = blind();
  if (lost.length > 0) {
    console.log(`BLIND: the planted violations went unseen, so a clean result would mean nothing.\n  ${lost.join("\n  ")}`);
    return ["page categories (blind)"];
  }
  const { gonogo: commit, published } = JSON.parse(readFileSync(resolve(ROOT, "reference/artifacts.json"), "utf8"));
  const root = gonogoRoot();
  const text = root === null ? undefined : listAt(root, commit);
  if (text === undefined) {
    console.log(`No gonogo checkout holding ${commit}, so its category list was not read.`);
    return IN_CI ? ["page categories (no gonogo checkout)"] : [];
  }
  if (text === null) {
    if (!listRequired(published.version)) {
      console.log(`gonogo ${published.version} was cut before it listed the page categories.`);
      return [];
    }
    console.log(`gonogo ${published.version} (${commit}) has no ${LIST}.`);
    return ["page categories (no list)"];
  }
  const paged = categoriesOf(PAGES);
  const faults = categoryFaults(JSON.parse(text), paged);
  if (faults.length > 0) {
    console.log(`gonogo's ${LIST} and the reference pages disagree:\n  ${faults.join("\n  ")}`);
    return ["page categories"];
  }
  console.log(`Page categories: ${flat(paged).length} pages, each named by gonogo's list, and every page it names is here (planted faults found: 2).`);
  return [];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (checkPageCategories().length > 0) process.exit(1);
}
