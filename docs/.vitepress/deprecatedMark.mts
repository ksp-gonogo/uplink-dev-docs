import type { MarkdownRenderer } from "vitepress";

/**
 * A deprecated heading carries its mark as markup, which the anchor plugin
 * copies into the permalink's `aria-label`. This leaves the label its words.
 */
export function deprecatedMark(md: MarkdownRenderer): void {
  md.core.ruler.push("deprecated-mark-label", (state) => {
    for (const token of state.tokens) {
      for (const child of token.children ?? []) {
        const label = child.type === "link_open" ? child.attrGet("aria-label") : null;
        if (label?.includes("deprecated-mark")) child.attrSet("aria-label", label.replace(/<[^>]*>/g, ""));
      }
    }
  });
}
