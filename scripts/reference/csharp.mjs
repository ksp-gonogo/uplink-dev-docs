/**
 * C# reference: xmldocmd reads the contract assembly and its XML doc file from
 * the installed NuGet package, and this module composes its per-member Markdown
 * into one page of several types.
 *
 * xmldocmd rather than DefaultDocumentation: DefaultDocumentation 1.2.5 writes a
 * `<para>` as indented raw HTML, which Markdown reads as a code block, and links
 * an undocumented member of this assembly to learn.microsoft.com.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { deprecatedBox, deprecatedCell, headingMd } from "./deprecation.mjs";
import { CONTRACT_DLL } from "./install.mjs";
import { INSTALL, ROOT } from "./paths.mjs";

const OUT = resolve(INSTALL, "xmldocmd");
const NAMESPACE = "Sitrep.Contract";
/** Every namespace xmldocmd writes a directory for: `Sitrep.Contract` and the ones under it. */
const namespaces = () => readdirSync(OUT, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith(NAMESPACE)).map((e) => e.name);

/** Run xmldocmd over the installed contract. Its Markdown lands in `.reference/xmldocmd`. */
export function runXmldocmd() {
  rmSync(OUT, { recursive: true, force: true });
  execFileSync("dotnet", ["tool", "restore"], { cwd: ROOT, stdio: "ignore" });
  execFileSync(
    "dotnet",
    ["xmldocmd", CONTRACT_DLL, OUT, "--skip-unbrowsable", "--clean", "--quiet"],
    { cwd: ROOT, stdio: "inherit" },
  );
}

/** The namespace directory holding a type's file, or undefined when the contract declares no public type by this name. */
const namespaceOf = (name) => namespaces().find((ns) => existsSync(resolve(OUT, ns, `${name}.md`)));

/** Whether the contract declares a public type by this name. */
export const isContractType = (name) => namespaceOf(name) !== undefined;

/** A file of xmldocmd's, by its path under its type's namespace. */
const read = (path) => readFileSync(resolve(OUT, namespaceOf(path.split("/")[0].replace(/\.md$/, "")), path), "utf8");

/**
 * The public types tagged `<category>name</category>`, in the order the XML
 * doc file lists them. A type nested in another has no page of its own, so it
 * is left out.
 */
export function contractCategory(name) {
  const xml = readFileSync(CONTRACT_DLL.replace(/\.dll$/, ".xml"), "utf8");
  const types = [];
  for (const [, id, doc] of xml.matchAll(/<member name="T:([^"]+)">([\s\S]*?)<\/member>/g)) {
    if (/<category>([^<]+)<\/category>/.exec(doc)?.[1].trim() !== name) continue;
    // xmldocmd writes a generic type to a file named by its arity, `StreamData-1.md`.
    const simple = id.split(".").pop().replace(/`(\d+)$/, "-$1");
    if (isContractType(simple)) types.push(simple);
  }
  if (types.length === 0) throw new Error(`no public type in ${NAMESPACE} carries <category>${name}</category>`);
  return types;
}

/** A file's body: no title, no See Also, no generator footer. */
function body(md) {
  return md
    .trim()
    .replace(/^# .*\n+/, "")
    .replace(/\n## See Also[\s\S]*?(?=\n---\n|$)/g, "")
    .replace(/<!-- DO NOT EDIT[^>]*-->\s*/g, "")
    // xmldocmd drops a `<b>` with the line break after it, so a bold sentence runs into the next link.
    .replace(/([.:;!?])(\[`)/g, "$1 $2")
    .trim();
}

/**
 * Rewrites xmldocmd's file links. A type on this page becomes an anchor, and
 * so does a member of one; a type on another contract page links there; a
 * name with no page keeps its name as code and loses the link.
 */
function relink(md, onPage, index) {
  return md.replace(/\[(`[^`]+`|[^\]]+)\]\(([^)]+)\.md\)/g, (_, text, target) => {
    const parts = target.replace(/^(\.\.?\/)+/, "").split("/").filter((p) => !p.startsWith(NAMESPACE));
    const shown = text.startsWith("`") ? text : `\`${text}\``;
    if (parts.length === 0 || parts.length > 2) return shown;
    const [type, member] = parts;
    if (onPage.has(type)) return `[${shown}](#${member ? `${type}.${member}` : type})`;
    const url = index?.url(type);
    return url ? `[${shown}](${member ? `${url}.${member}` : url})` : shown;
  });
}

/** xmldocmd's parameter table, with its headings in the site's case. */
const tidyTables = (md) =>
  md
    .replace(/^\| parameter \| description \|$/gm, "| Parameter | Description |")
    .replace(/^\| name \| value \| description \|$/gm, "| Name | Value | Description |");

/** The member files a type page links to, in the order it lists them. */
function memberFiles(typeMd, type) {
  const files = [];
  for (const m of typeMd.matchAll(new RegExp(`\\]\\((${type}/[^)]+\\.md)\\)`, "g"))) {
    if (!files.includes(m[1])) files.push(m[1]);
  }
  return files;
}

/** A fenced `csharp` block with its body captured. */
const CSHARP_BLOCK = /```csharp\n([\s\S]*?)\n```/g;

/**
 * Whether a `csharp` block is a type's declaration. xmldocmd fences a doc
 * comment's own `<code>` (a wire diagram, an example) with the same language,
 * so the declaration is told apart by its shape: modifiers, then the kind.
 */
export const isDeclaration = (block) =>
  /^(?:\[[^\n]*\]\s*)*(?:(?:public|internal|protected|private|static|sealed|abstract|readonly|partial|unsafe)\s+)*(?:class|struct|interface|enum|delegate|record)\b/.test(block.trim());

let deprecatedDocs;

/** Each XML doc member with a `<deprecated>` element, as its id and the element's contents. */
function deprecatedMembers() {
  deprecatedDocs ??= [...readFileSync(CONTRACT_DLL.replace(/\.dll$/, ".xml"), "utf8").matchAll(/<member name="([^"]+)">([\s\S]*?)<\/member>/g)].flatMap(
    ([, id, doc]) => {
      const text = /<deprecated>([\s\S]*?)<\/deprecated>/.exec(doc)?.[1];
      return text === undefined ? [] : [[id, text]];
    },
  );
  return deprecatedDocs;
}

/**
 * Every type and member the XML doc file marks `<deprecated>`, as `Type` or
 * `Type.Member`, with what it says.
 */
export function contractDeprecations(index) {
  const found = new Map();
  for (const [id, text] of deprecatedMembers()) {
    const parts = id.slice(2).replace(/\(.*$/, "").slice(NAMESPACE.length + 1).split(".");
    const owner = parts[0].replace(/`(\d+)$/, "-$1");
    const member = parts[1] === "#ctor" ? owner : parts[1]?.replace(/`+\d+$/, "");
    const name = member ? `${owner}.${member}` : owner;
    const write = () => xmlDocMd(text, index);
    found.set(name, index ? index.within(true, write) : write());
  }
  return found;
}

/** An enumeration's values table, each deprecated value's row marked. */
const markValues = (md, type, gone) =>
  md.replace(/^\| (\w+) \| (`[^`]+`) \| (.*) \|$/gm, (row, name, value, description) =>
    gone.has(`${type}.${name}`) ? `| ${name} | ${value} | ${deprecatedCell(gone.get(`${type}.${name}`), description)} |` : row,
  );

/**
 * One type's section: its summary and declaration, then each member's. The
 * page's own type has no heading of its own and its members sit at `##`;
 * every other type is a `###` with its members at `####`.
 */
function typeMd(type, onPage, lead, example, index, { box = true } = {}) {
  const gone = contractDeprecations(index);
  const page = read(`${type}.md`);
  const kind = /^# \S+ (\w+)/.exec(page)?.[1] ?? "";
  const [head, table] = body(page).split(/\n## (?:Public )?Members\n/);
  const memberLevel = lead ? "###" : "####";
  const members = [];
  const declarations = [];
  if (kind !== "enumeration") {
    for (const file of memberFiles(table ?? "", type)) {
      const member = file.split("/")[1].replace(/\.md$/, "");
      const sections = read(file)
        .split(/\n---\n/)
        .map((section) => relink(tidyTables(body(section)), onPage, index))
        // xmldocmd heads a member's Return Value, Exceptions and Remarks at `##`; they belong under the member.
        .map((section) => section.replace(/^## /gm, `${memberLevel}# `));
      // xmldocmd writes a sentence for the implicit constructor, which says nothing about the type.
      if (sections.every((section) => section.startsWith("The default constructor."))) continue;
      for (const section of sections) {
        const signature = /```csharp\n([\s\S]*?)\n```/.exec(section)?.[1];
        if (signature) declarations.push(`    ${signature.replace(/^public /, kind === "interface" ? "" : "public ").trim().replace(/\n\s*/g, "\n        ")}${/[;}]$/.test(signature) ? "" : ";"}`);
      }
      const heading = member === type ? `${type} constructor` : member;
      const memberGone = gone.get(`${type}.${member}`);
      members.push(headingMd(memberLevel.length, heading, `${type}.${member}`, memberGone !== undefined));
      if (memberGone !== undefined) members.push(deprecatedBox(memberGone));
      members.push(sections.join("\n\n"));
    }
  }
  if (kind === "enumeration") {
    for (const m of head.matchAll(/^\| (\w+) \| `([^`]+)` \|/gm)) declarations.push(`    ${m[1]} = ${m[2]},`);
  }
  // The type's own block shows the whole declaration, every member's signature included.
  const whole = head.replace(CSHARP_BLOCK, (block, declaration) =>
    !isDeclaration(declaration)
      ? block
      : declarations.length === 0
        ? `\`\`\`csharp\n${declaration}\n\`\`\``
        : `\`\`\`csharp\n${declaration}\n{\n${declarations.join("\n")}\n}\n\`\`\``,
  );
  const out = [];
  // A generic type's file is named by its arity; the page shows it as the author writes it.
  const shown = type.replace(/-1$/, "&lt;T&gt;");
  if (!lead) out.push(headingMd(3, shown, type, gone.has(type)));
  if (box && gone.has(type)) out.push(deprecatedBox(gone.get(type)));
  const own = markValues(relink(tidyTables(whole.replace(/\n## Values\n/, "\n")), onPage, index), type, gone);
  out.push(lead ? own : own.replace(/^## /gm, "#### "));
  if (lead && members.length > 0) out.push("## Members {#members}");
  out.push(...members);
  if (example) out.push(example);
  return out.join("\n\n");
}

/**
 * The page body: the first of `types` is the page's subject, and the rest are
 * grouped under "Related types". `examples` maps a type to a `<<<` include
 * shown after it.
 */
export function contractMd(types, examples, index, { leadBox = true } = {}) {
  const onPage = new Set(types);
  for (const type of types) {
    if (!isContractType(type)) throw new Error(`${NAMESPACE} has no public type ${type}`);
  }
  const [lead, ...rest] = types;
  // A deprecated type's own section links to what it names as any deprecated entry does.
  const section = (type, isLead, options) =>
    index.within(index.isDeprecated(type), () => typeMd(type, onPage, isLead, examples[type], index, options));
  return [
    section(lead, true, { box: leadBox }),
    rest.length > 0 ? "## Related types {#related-types}" : "",
    ...rest.map((type) => section(type, false)),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** A type's summary, its first paragraph, linked through `index`. */
export const contractSummary = (type, index) => relink(body(read(`${type}.md`)).split(/\n{2,}/)[0], new Set(), index);

/** An XML doc fragment as Markdown: `<c>` and a `<see cref>` as code, linked through `index`, and `<para>` as paragraphs. */
function xmlDocMd(xml, index) {
  const linkedName = (name) => {
    const url = index?.url(name);
    return url ? `[\`${name}\`](${url})` : `\`${name}\``;
  };
  return xml
    .replace(/<see\s+cref="\w:([^"]+)"\s*\/>/g, (_, cref) => linkedName(cref.split(".").pop().replace(/`\d+$/, "")))
    .replace(/<c>([\s\S]*?)<\/c>/g, (_, text) => `\`${text}\``)
    .replace(/<\/?para>/g, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .split(/\n{2,}/)
    .map((para) => para.trim().replace(/\s*\n\s*/g, " "))
    .filter(Boolean)
    .join("\n\n");
}

/**
 * What a category's page is for: the `<categoryDescription>` element one type
 * in the category carries beside its `<category>`. Empty when none does; an
 * error when more than one does.
 */
export function contractCategoryDescription(name, index) {
  const xml = readFileSync(CONTRACT_DLL.replace(/\.dll$/, ".xml"), "utf8");
  const found = [];
  for (const [, id, doc] of xml.matchAll(/<member name="T:([^"]+)">([\s\S]*?)<\/member>/g)) {
    if (/<category>([^<]+)<\/category>/.exec(doc)?.[1].trim() !== name) continue;
    const description = /<categoryDescription>([\s\S]*?)<\/categoryDescription>/.exec(doc)?.[1];
    if (description) found.push({ id, description });
  }
  if (found.length > 1) {
    throw new Error(`<category>${name}</category> is described by ${found.map((f) => f.id).join(", ")}: keep one <categoryDescription>`);
  }
  return found.length === 1 ? xmlDocMd(found[0].description, index) : "";
}

/** The `| a | b |` cells of a table row, unescaped pipes only. */
const cells = (row) => row.replace(/^\||\|\s*$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());

/** An enumeration's values as a table of each name and what it means, linked through `index`. */
export function contractEnumValuesMd(type, index) {
  const table = /\n## Values\n+([\s\S]*?)(?=\n## |\n*$)/.exec(read(`${type}.md`))?.[1];
  if (!table) throw new Error(`${type} is not an enumeration with a Values table`);
  const rows = table.trim().split("\n").slice(2).map(cells);
  if (rows.length === 0) throw new Error(`${type} lists no values`);
  const gone = contractDeprecations(index);
  const lines = rows.map(([name, , description]) => {
    const said = relink(description, new Set(), index);
    return `| \`${name}\` | ${gone.has(`${type}.${name}`) ? deprecatedCell(gone.get(`${type}.${name}`), said) : said} |`;
  });
  return `| Value | Meaning |\n| --- | --- |\n${lines.join("\n")}`;
}

/** Each `static readonly` member of a class of constants as a table of its name and what it means, each name linked to its entry. */
export function contractConstantsMd(type, index) {
  const members = /\n## Public Members\n+([\s\S]*?)(?=\n## |\n*$)/.exec(read(`${type}.md`))?.[1];
  if (!members) throw new Error(`${type} has no Public Members table`);
  const url = index?.url(type);
  const gone = contractDeprecations(index);
  const rows = members.trim().split("\n").slice(2).map(cells).flatMap(([signature, description]) => {
    const name = /^static\s+readonly\s+\[(\w+)\]/.exec(signature)?.[1];
    if (!name) return [];
    const text = gone.get(`${type}.${name}`);
    const said = relink(description, new Set(), index);
    const shown = url && text === undefined ? `[\`${name}\`](${url}.${name})` : `\`${name}\``;
    return [`| ${shown} | ${text === undefined ? said : deprecatedCell(text, said)} |`];
  });
  if (rows.length === 0) throw new Error(`${type} lists no constants`);
  return `| Code | Meaning |\n| --- | --- |\n${rows.join("\n")}`;
}
