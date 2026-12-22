/**
 * The shrink-only rules every debt list in this repo follows, as pure
 * functions so `check-ratchets.mjs` can grade a planted violation with the
 * same code the real lists go through.
 */

/** Counts over a ceiling, and entries whose violation is already gone. */
export function againstDebt(counts, debt) {
  const over = [];
  const stale = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = debt[file] ?? 0;
    if (count > allowed) over.push({ file, count, allowed });
  }
  for (const [file, allowed] of Object.entries(debt)) {
    const count = counts[file] ?? 0;
    if (count < allowed) stale.push({ file, count, allowed });
  }
  return { over, stale };
}

/** Links with no reference entry that the list does not allow, and allowed names that now resolve. */
export function linkDebtFaults(missed, debtList) {
  const debt = new Set(debtList);
  return {
    unresolved: missed.filter((name) => !debt.has(name)),
    stale: [...debt].filter((name) => !missed.includes(name)),
  };
}

/** Every name the page coverage lists hold, whichever list it is in. */
const coverageNames = ({ NOT_FOR_AUTHORS = {}, UNPAGED_EXPORTS = [], UNPAGED_WIDGETS = [] }) => [
  ...Object.keys(NOT_FOR_AUTHORS).map((specifier) => `${specifier} (whole entry point)`),
  ...UNPAGED_EXPORTS.flatMap(({ specifier, names }) => names.map((name) => `${specifier} ${name}`)),
  ...UNPAGED_WIDGETS.map(({ widget }) => `the ${widget} widget`),
];

/** The names `after`'s page coverage lists hold that `before`'s did not. */
export function grownCoverage(before, after) {
  const had = new Set(coverageNames(before));
  return coverageNames(after).filter((name) => !had.has(name));
}
