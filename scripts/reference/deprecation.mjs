/**
 * How a deprecated entry is written on a reference page, so TypeScript and C#
 * pages say it the same way.
 */

/** The warning box that sits directly under the heading it is about. */
export const deprecatedBox = (text) => `::: warning Deprecated\n${text}\n:::`;

/** The one-word mark on a member's row, where a box cannot go. */
export const ROW_MARK = '<span class="deprecated-mark">Deprecated</span>';

/**
 * The mark on a deprecated entry's heading. It is read by the page outline and
 * hidden on the heading itself, where the box below already says it.
 */
export const HEADING_MARK = '<span class="deprecated-mark">(deprecated)</span>';

/** A heading of `level` with an explicit anchor, marked when its entry is deprecated. */
export const headingMd = (level, text, anchor, deprecated) =>
  `${"#".repeat(level)} ${text}${deprecated ? ` ${HEADING_MARK}` : ""} {#${anchor}}`;

/** A table cell's description with the mark and the deprecation text ahead of it. */
export const deprecatedCell = (text, description) =>
  [`${ROW_MARK} ${text.replace(/\s*\n\s*/g, " ").replace(/(?<!\\)\|/g, "\\|")}`.trim(), description].filter(Boolean).join("<br><br>");
