/**
 * The pages that list other pages: a package's index, the reference index
 * over every section, and the Topic and command lists. Each is read from the
 * page modules and the packages, so a new page or a new Topic appears on them
 * with no edit here.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deprecatedBox, headingMd, ROW_MARK } from "./deprecation.mjs";
import { INSTALL, PUBLISHED } from "./paths.mjs";
import { cellSafe, code, deprecationOf, dropRestatedId, partsMd, typeMd } from "./typescript.mjs";

/**
 * The sections of the reference, in the order the sidebar shows them. Each is
 * a directory of pages, named as its sidebar group is, and the package whose
 * description introduces it.
 */
export const SECTIONS = [
  {
    dir: "reference/concepts",
    name: "Concepts",
    about: "The ideas the rest of the reference assumes: actions and bindings, augments and slots, the binary lane, delay and vantage, domains and seats, held and reckoned readings, and stations. Read these first.",
  },
  { dir: "reference/mod", name: "Mod API", nuget: "KspGonogo.Sitrep.Contract", specifier: "Sitrep.Contract" },
  { dir: "reference/client", name: "Client SDK", package: "@ksp-gonogo/sitrep-sdk" },
  {
    dir: "reference/widgets",
    name: "Widgets",
    about:
      "The widgets the Gonogo app ships. Each page opens with the widget and a table of the Topics it reads, the commands it sends, the actions an input can be bound to and its default and smallest sizes, then shows it as it draws and in each state, and ends with the slots an Uplink can extend it through. A widget that charts whatever Topics the operator chooses lists those under its settings and not as Topics it reads.",
  },
  { dir: "reference/tools", name: "uplink-tools", package: "@ksp-gonogo/uplink-tools" },
  { dir: "reference/ui-kit", name: "ui-kit", package: "@ksp-gonogo/ui-kit" },
];

/** The section a page sits in: a subpath's pages (`reference/client/testing/...`) sit in their package's. */
export const sectionOf = (page) => page.path.split("/").slice(0, 2).join("/");

/** The first sentence of a description in Markdown, on one line. */
export function firstSentence(md) {
  const para = (md ?? "").trim().split(/\n{2,}/)[0].replace(/\s*\n\s*/g, " ");
  return /^([\s\S]*?[.!?])(?=\s+[A-Z[`(*]|$)/.exec(para)?.[1] ?? para;
}

const manifestOf = (name) => JSON.parse(readFileSync(resolve(INSTALL, "node_modules", ...name.split("/"), "package.json"), "utf8"));

/**
 * The opening paragraph of a packed README: the first one after its title
 * that is prose, not a heading, a list, a quote, a table or code.
 */
function readmeLead(name) {
  const readme = resolve(INSTALL, "node_modules", ...name.split("/"), "README.md");
  if (!existsSync(readme)) return "";
  const paragraphs = readFileSync(readme, "utf8").split(/\n{2,}/).map((p) => p.trim());
  return paragraphs.find((p) => p && !/^(#|```|[-*>|]|\d+\.)/.test(p))?.replace(/\s*\n\s*/g, " ") ?? "";
}

/** The contract package's own description, off the nuspec the installer extracted. */
function nuspecDescription() {
  const nuspec = readFileSync(resolve(INSTALL, "contract/KspGonogo.Sitrep.Contract.nuspec"), "utf8");
  return /<description>([^<]+)<\/description>/.exec(nuspec)?.[1].trim() ?? "";
}

/**
 * What a section's package says it is: the root doc comment of its entry
 * point (`@packageDocumentation`), else the opening paragraph of its packed
 * README. The contract's is its NuGet description.
 */
export function describeSection(section, projects, index) {
  if (section.about) return section.about;
  if (section.nuget) return nuspecDescription();
  if (!section.package) return "";
  const comment = projects[section.package]?.comment;
  if (comment?.summary?.length) return partsMd(comment.summary, index).trim();
  return readmeLead(section.package);
}

/** What the install line fetches, or that the package is not published at it yet. */
export function publishedMd(name) {
  if (PUBLISHED.pending?.includes(name)) {
    return `\`${name}\` is not on npm at the ${PUBLISHED.name} yet: it arrives with the next one.`;
  }
  return `The \`${PUBLISHED.npmTag}\` tag is the ${PUBLISHED.name}, ${PUBLISHED.version}, which these pages document.`;
}

/** The install line for a package and every peer it needs that is not optional. */
function installMd(name) {
  const manifest = manifestOf(name);
  const optional = manifest.peerDependenciesMeta ?? {};
  const peers = Object.entries(manifest.peerDependencies ?? {})
    .filter(([peer]) => !optional[peer]?.optional)
    .map(([peer, range]) => (peer.startsWith("@ksp-gonogo/") ? `${peer}@${PUBLISHED.npmTag}` : range === "*" ? peer : /[\s|]/.test(range) ? `"${peer}@${range}"` : `${peer}@${range}`));
  return `\`\`\`bash\nnpm install ${[`${name}@${PUBLISHED.npmTag}`, ...peers].join(" ")}\n\`\`\`\n\n${publishedMd(name)}`;
}

/**
 * One package's index: what the package is, how to install it, then every
 * page in its section with the opening sentence of its lead, one table per
 * entry point. `leadOf` gives a page's lead description in Markdown.
 */
export function packageIndexMd(page, { pages, projects, index, urlOf, specifierOf, version, leadOf }) {
  const section = SECTIONS.find((s) => s.dir === sectionOf(page));
  if (!section?.package) throw new Error(`${page.path} is an index page outside any package's section`);
  const listed = pages.filter((p) => p !== page && sectionOf(p) === section.dir);
  const byEntry = new Map();
  for (const p of [...listed].sort((a, b) => (a.entry ?? "").localeCompare(b.entry ?? "") || a.title.localeCompare(b.title))) {
    const specifier = p.package ? specifierOf(p) : section.package;
    if (!byEntry.has(specifier)) byEntry.set(specifier, []);
    byEntry.get(specifier).push(p);
  }
  const out = [
    `# ${page.title}`,
    `${code(section.package)} · ${version(section.package)}`,
    describeSection(section, projects, index),
    installMd(section.package),
  ];
  for (const [specifier, group] of byEntry) {
    const entry = specifier.slice(section.package.length + 1);
    out.push(byEntry.size === 1 ? "## Pages {#pages}" : `## ${code(specifier)} {#${entry || "pages"}}`);
    const rows = group.map((p) => `| [${p.title}](${urlOf(p)}) | ${cellSafe(firstSentence(leadOf(p))).replace(/(?<!\\)\|/g, "\\|")} |`);
    out.push(`| Page | Description |\n| --- | --- |\n${rows.join("\n")}`);
  }
  return out;
}

/** The reference index: each section, what its package is, and a link to every page in it. */
export function referenceIndexMd(page, { pages, projects, index, urlOf, title }) {
  const out = [
    `# ${page.title}`,
    "The reference describes what an Uplink is built against. Concepts explain the ideas the other sections assume. The Mod API is the C# contract an Uplink's game-side plugin implements, and the Client SDK is the TypeScript package its client imports, with ui-kit as the design system the client draws with. uplink-tools is the command line that scaffolds, builds and checks an Uplink, and Widgets documents the widgets the app ships and the slots each lets an Uplink fill. A concept and an API page can share a name, such as Delay and vantage: the concept explains the idea, so read it first, and the API page lists the functions and types.",
  ];
  for (const section of SECTIONS) {
    const listed = pages.filter((p) => p !== page && sectionOf(p) === section.dir);
    if (listed.length === 0) continue;
    const home = listed.find((p) => p.path === `${section.dir}/index.md`);
    out.push(home ? `## [${section.name}](${urlOf(home)}) {#${section.dir.split("/")[1]}}` : `## ${section.name} {#${section.dir.split("/")[1]}}`);
    const specifier = section.package ?? section.specifier;
    if (specifier) out.push(code(specifier));
    const description = describeSection(section, projects, index);
    if (description) out.push(description);
    const links = listed.filter((p) => p !== home).sort((a, b) => title(a).localeCompare(title(b)));
    out.push(links.map((p) => `[${title(p)}](${urlOf(p)})`).join(" · "));
  }
  return out;
}

/** The names a constant tuple such as `TOPIC_IDS` holds. */
function tupleOf(project, name) {
  let type = project.getChildByName(name)?.type;
  if (type?.type === "typeOperator") type = type.target;
  if (type?.type !== "tuple") throw new Error(`${name} is not a constant tuple in ${project.name}`);
  return type.elements.map((e) => e.value);
}

/** Ids grouped by their first segment, in name order. */
function byPrefix(ids) {
  const groups = new Map();
  for (const id of [...ids].sort()) {
    const prefix = id.split(".")[0];
    if (!groups.has(prefix)) groups.set(prefix, []);
    groups.get(prefix).push(id);
  }
  return groups;
}

/** Each member of a map interface by name, with its type as Markdown. */
function mapTypes(project, name, index) {
  const map = project.getChildByName(name);
  if (!map) throw new Error(`${project.name} does not export ${name}`);
  index.subject = name;
  return new Map(
    (map.children ?? []).map((m) => [m.name, index.within(deprecationOf(m, index) !== null, () => cellSafe(typeMd(m.type, index)))]),
  );
}

/** Each id a map interface marks deprecated, with what its `@deprecated` says. */
function mapDeprecations(project, name, index) {
  const members = project.getChildByName(name)?.children ?? [];
  return new Map(members.map((m) => [m.name, deprecationOf(m, index)]).filter(([, text]) => text !== null));
}

/** One table per prefix, each id with a column per map. */
function idTablesMd(ids, columns, level, marked = new Map()) {
  const out = [];
  for (const [prefix, group] of byPrefix(ids)) {
    out.push(`${"#".repeat(level)} ${code(prefix)} {#${prefix}}`);
    const rows = group.map((id) => {
      const mark = marked.has(id) ? ` ${ROW_MARK}` : "";
      return `| ${code(id)}${mark} | ${columns.map(([, types]) => types.get(id) ?? "").join(" | ")} |`;
    });
    const head = ["Id", ...columns.map(([heading]) => heading)];
    out.push(`| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n${rows.join("\n")}`);
  }
  return out.join("\n\n");
}

/**
 * What each entry of a map carries, in one sentence: the entry's own doc
 * comment where it has one, otherwise the opening sentence of the payload
 * type it names.
 */
function mapDescriptions(project, name, index) {
  const map = project.getChildByName(name);
  const sentence = (summary) => (summary?.length ? cellSafe(firstSentence(partsMd(summary, index))).replace(/(?<!\\)\|/g, "\\|") : "");
  return new Map(
    (map.children ?? []).map((m) => {
      const own = sentence(m.comment?.summary);
      const isList = m.type?.type === "array";
      const target = isList ? m.type.elementType : m.type;
      const payload = target?.type === "reference" ? sentence(target.reflection?.comment?.summary) : "";
      return [m.name, whatItCarries(own || payload, isList)];
    }),
  );
}

/**
 * A payload's opening sentence as a table cell beside its Topic id: the id is
 * already in the row, so a leading "The `x` Topic payload:" is dropped. A Topic
 * whose payload is a list carries the comment of one entry, so the cell says it
 * is a list of them.
 */
export function whatItCarries(text, isList) {
  if (!text) return text;
  const stripped = dropRestatedId(text).replace(/^One entry in the `[\w.]+` (?:Topic )?payload,?:?\s*/, "");
  const lowerFirst = (t) => (/^[A-Z][a-z]/.test(t) ? `${t[0].toLowerCase()}${t.slice(1)}` : t);
  if (isList) return `A list. Each entry is ${lowerFirst(stripped)}`;
  return /^[a-z]/.test(stripped) ? `${stripped[0].toUpperCase()}${stripped.slice(1)}` : stripped;
}

/** Every Topic the sdk declares, grouped by prefix, with the type of its payload and what it carries. */
export function topicListMd(sdk, index, level = 2) {
  const columns = [
    ["Payload", mapTypes(sdk, "TopicPayloadMap", index)],
    ["What it carries", mapDescriptions(sdk, "TopicPayloadMap", index)],
  ];
  const gone = mapDeprecations(sdk, "TopicPayloadMap", index);
  const ids = tupleOf(sdk, "TOPIC_IDS");
  const live = idTablesMd(ids.filter((id) => !gone.has(id)), columns, level);
  if (gone.size === 0) return live;
  const texts = [...new Set(gone.values())];
  const said = texts.length === 1 ? texts[0] : [...gone].map(([id, text]) => `${code(id)}: ${text}`).join("\n\n");
  const rows = [...gone.keys()].sort().map((id) => `| ${code(id)} | ${columns.map(([, cells]) => cells.get(id) ?? "").join(" | ")} |`);
  const table = `| Id | Payload | What it carries |\n| --- | --- | --- |\n${rows.join("\n")}`;
  return [live, headingMd(level, "Deprecated", "deprecated", false), deprecatedBox(said), table].join("\n\n");
}

/** Every command the sdk declares, grouped by prefix, with what it takes and what it replies with. */
export function commandListMd(sdk, index, level = 2) {
  return idTablesMd(
    tupleOf(sdk, "COMMAND_IDS"),
    [
      ["Arguments", mapTypes(sdk, "CommandArgsMap", index)],
      ["Reply", mapTypes(sdk, "CommandReplyMap", index)],
    ],
    level,
    new Map([...mapDeprecations(sdk, "CommandArgsMap", index), ...mapDeprecations(sdk, "CommandReplyMap", index)]),
  );
}

/** The Topic list page: the lead's description, then every Topic. */
export function topicsPageMd(page, { sdk, index, version, leadOf }) {
  const link = (name) => `[${code(name)}](${index.url(name)})`;
  return [
    `# ${page.title}`,
    `Every Topic the SDK declares, by prefix (a channel in these descriptions is a Topic), with the type of its payload and what it carries. The ids are the members of ${link("TOPIC_IDS")} and the payload types are in ${link("TopicPayloadMap")}.`,
    leadOf(page),
    `${code(page.package)} · ${version(page.package)}`,
    topicListMd(sdk, index),
  ];
}

/** A comment's summary as one line of Markdown, empty when it has none. */
const summaryMd = (comment, index) => (comment?.summary?.length ? cellSafe(partsMd(comment.summary, index).trim().replace(/\s*\n\s*/g, " ")).replace(/(?<!\\)\|/g, "\\|") : "");

/**
 * The values a reading's `state` takes, each with the doc comment on that
 * variant of `TopicCurrency`.
 */
export function readingStatesMd(sdk, index) {
  const alias = sdk.getChildByName("TopicCurrency")?.type;
  if (alias?.type !== "union") throw new Error(`TopicCurrency is not a union in ${sdk.name}`);
  const rows = alias.types.map((variant) => {
    const state = variant.declaration?.children?.find((c) => c.name === "state");
    const value = state?.type?.value;
    if (typeof value !== "string") throw new Error("a TopicCurrency variant has no literal `state`");
    const meaning = summaryMd(state.comment, index);
    if (!meaning) throw new Error(`the "${value}" variant of TopicCurrency has no doc comment on its state`);
    return `| ${code(`"${value}"`)} | ${meaning} |`;
  });
  return `| ${code("state")} | Meaning |\n| --- | --- |\n${rows.join("\n")}`;
}

/** The commands a `@readBy` tag names, in the order it lists them. */
const readByOf = (member) => {
  const tag = member.comment?.blockTags?.find((t) => t.tag === "@readBy");
  return tag ? tag.content.map((p) => p.text).join("").split(",").map((c) => c.trim()).filter(Boolean) : [];
};

/**
 * Every field of `UplinkDeclaration`: its name linked to its entry, the
 * `uplink-tools` commands its `@readBy` tag names, and the opening sentence of
 * its comment.
 */
export function declarationFieldsMd(manifest, index) {
  const declaration = manifest.getChildByName("UplinkDeclaration");
  if (!declaration) throw new Error(`${manifest.name} does not export UplinkDeclaration`);
  const owner = index.url("UplinkDeclaration")?.split("#")[0];
  const rows = (declaration.children ?? []).map((field) => {
    const readers = readByOf(field);
    if (readers.length === 0) throw new Error(`UplinkDeclaration.${field.name} has no @readBy tag`);
    const name = owner ? `[${code(field.name)}](${owner}#UplinkDeclaration.${field.name})` : code(field.name);
    const what = cellSafe(firstSentence(partsMd(field.comment?.summary ?? [], index))).replace(/(?<!\\)\|/g, "\\|");
    return `| ${name} | ${readers.map(code).join(", ")} | ${what} |`;
  });
  return `| Field | Read by | What it is |\n| --- | --- | --- |\n${rows.join("\n")}`;
}
