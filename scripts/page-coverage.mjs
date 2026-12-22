/**
 * What the published packages ship and which of it is on no reference page.
 *
 * The entry points come from each package's own export map, never from the
 * pages: an entry point no page names is the one whose exports have no page.
 * `npm run reference` fails on anything found here that
 * `page-coverage-debt.mjs` does not list, and on anything listed there that is
 * found no longer.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { INSTALL } from "./reference/paths.mjs";
import { loadPackage } from "./reference/typescript.mjs";
import { carries } from "../reference/pages.mjs";

/** Every entry point of `names` that ships declarations, from the export maps installed under `install`. */
export function entryPointsOf(names, install = INSTALL) {
  return names.flatMap((name) => {
    const { exports = {} } = JSON.parse(readFileSync(resolve(install, "node_modules", name, "package.json"), "utf8"));
    return Object.entries(exports)
      .filter(([, target]) => (typeof target === "string" ? target : target?.types)?.endsWith(".d.ts"))
      .map(([key]) => (key === "." ? { package: name, specifier: name } : { package: name, entry: key.slice(2), specifier: `${name}/${key.slice(2)}` }));
  });
}

/** The names an entry point exports that our own packages declare; one passed through from another package is documented there. */
export const ownExports = (project) =>
  (project.children ?? []).filter((c) => (c.sources ?? []).some((s) => s.fullFileName.includes("/@ksp-gonogo/"))).map((c) => c.name);

/** Every export of `surface` (names by specifier) that `isPaged` has no page for, as `{ specifier, name }`. */
export function unpagedExports(surface, isPaged) {
  return Object.entries(surface).flatMap(([specifier, names]) =>
    [...new Set(names)].filter((name) => !isPaged(name)).map((name) => ({ specifier, name })),
  );
}

/**
 * The unpaged exports the debt list does not allow, and the entries it holds
 * for nothing. An entry whose `since` is a later release than `version` is not
 * graded: that build has no such export.
 */
export function exportFaults(unpaged, debt, version) {
  const key = ({ specifier, name }) => `${specifier} ${name}`;
  const found = new Set(unpaged.map(key));
  const entries = debt.flatMap(({ specifier, names, since }) => names.map((name) => ({ specifier, name, since })));
  const listed = new Set(entries.map(key));
  return {
    unlisted: [...found].filter((k) => !listed.has(k)),
    stale: entries.filter((e) => (!e.since || carries(version, e.since)) && !found.has(key(e))).map(key),
  };
}

/** The recorded widgets no widget page shows and the debt list does not allow, and the entries it holds for nothing. */
export function widgetFaults(recorded, paged, debt, version) {
  const listed = new Set(debt.map((e) => e.widget));
  const unpaged = recorded.filter((id) => !paged.includes(id));
  return {
    unlisted: unpaged.filter((id) => !listed.has(id)),
    stale: debt.filter((e) => (!e.since || carries(version, e.since)) && !unpaged.includes(e.widget)).map((e) => e.widget),
  };
}

/** The faults planted among three widgets that went unseen. */
export function blindToWidgets() {
  const { unlisted, stale } = widgetFaults(["paged", "unpaged", "later"], ["paged"], [{ widget: "paged" }, { widget: "later" }], "1.0.0");
  const lost = [];
  if (unlisted.join() !== "unpaged") lost.push("a widget with no page");
  if (stale.join() !== "paged") lost.push("a debt entry for a widget that has a page");
  return lost;
}

const PLANT = "@ksp-gonogo/planted";

/**
 * Installs a package with one export on a page, one on none, and a whole entry
 * point no page names, reads it through the same functions, and returns the
 * faults that went unseen.
 */
export async function blindToExports() {
  const install = resolve(INSTALL, "plant");
  const dir = resolve(install, "node_modules", PLANT);
  rmSync(install, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const exports = { ".": { types: "./index.d.ts" }, "./unnamed": { types: "./unnamed.d.ts" }, "./data.json": "./data.json" };
  writeFileSync(resolve(dir, "package.json"), JSON.stringify({ name: PLANT, version: "0.0.0", exports }));
  writeFileSync(resolve(dir, "index.d.ts"), "export declare const paged: 1;\nexport declare const unpaged: 1;\n");
  writeFileSync(resolve(dir, "unnamed.d.ts"), "export declare const onAnUnnamedEntry: 1;\n");
  const files = ["index.d.ts", "unnamed.d.ts"].map((file) => `node_modules/${PLANT}/${file}`);
  const { compilerOptions } = JSON.parse(readFileSync(resolve(INSTALL, "tsconfig.json"), "utf8"));
  writeFileSync(resolve(install, "tsconfig.json"), JSON.stringify({ compilerOptions, files }));

  const surface = {};
  for (const { package: name, entry, specifier } of entryPointsOf([PLANT], install)) {
    surface[specifier] = ownExports(await loadPackage(name, entry, install));
  }
  const unpaged = unpagedExports(surface, (name) => name === "paged");
  const { unlisted, stale } = exportFaults(unpaged, [{ specifier: PLANT, names: ["paged"] }], "1.0.0");
  const lost = [];
  if (!unlisted.includes(`${PLANT} unpaged`)) lost.push("an export on no page");
  if (!unlisted.includes(`${PLANT}/unnamed onAnUnnamedEntry`)) lost.push("an entry point no page names");
  if (stale.join() !== `${PLANT} paged`) lost.push("a debt entry for an export that has a page");
  if (unlisted.length > 2) lost.push(`(clean) an export with a page was faulted: ${unlisted.join(", ")}`);
  return lost;
}
