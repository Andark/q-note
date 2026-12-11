// The editor, for plugins: `import { LydieEditor } from "@lydie/plugin-api/editor"`. Markdown
// conversion is a host facility (`useApp().editor`), so plugins never import @lydie/markdown.
export * from "@lydie/editor";

export { anchorAt, docText, offsetsOf, rangeOf } from "./editor-text.ts";
export type { DocText, Range } from "./editor-text.ts";
