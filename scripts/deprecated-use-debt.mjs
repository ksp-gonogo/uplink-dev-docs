/**
 * Live declarations whose types really use a deprecated type, each as
 * `"<symbol> uses <deprecated symbol>"`. The name is shown as code with no
 * link, as every reference to a deprecated entry is. Read by
 * `npm run reference`, which fails on a use that is not here and on an entry
 * that no longer happens. It only shrinks.
 */
export const LIVE_USES_OF_DEPRECATED = [];
