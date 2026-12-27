/*
 * Stands in for "prismjs" (next.config.js). @lexical/code sets up a "diff" language on it as it loads, so there has to
 * be something there; colouring code itself (registerCodeHighlighting) is not used on this site. To use it, take the
 * two "prismjs" lines out of next.config.js.
 */
globalThis.Prism = globalThis.Prism || {languages: {}};
