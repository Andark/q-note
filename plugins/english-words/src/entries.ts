import { describeQuote } from "@lydie/plugin-api";
import type { PluginRecord, ThreadAnchor } from "@lydie/plugin-api";
import { docText, offsetsOf } from "@lydie/plugin-api/editor";
import type { Editor } from "@lydie/plugin-api/editor";

export const COLLECTION = "entries";
export const SCHEMA_VERSION = 1;
export const MAX_PHRASE = 500;
export const MAX_PHONETIC = 500;
export const MAX_MEANING = 4000;

export type Entry = {
  phrase: string;
  phonetic: string;
  exampleSentence: string;
  meaning: string;
  anchor: ThreadAnchor;
};

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

export function capture(editor: Editor): Entry | null {
  const text = docText(editor.state.doc);
  const selected = offsetsOf(text, editor.state.selection);
  if (!selected || selected.end - selected.start > MAX_PHRASE) return null;
  const anchor = describeQuote(text.text, selected);
  const blockStart = text.text.lastIndexOf("\n", selected.start - 1) + 1;
  const nextBreak = text.text.indexOf("\n", selected.end);
  const blockEnd = nextBreak === -1 ? text.text.length : nextBreak;
  const paragraph = text.text.slice(blockStart, blockEnd);
  const segments = sentences.segment(paragraph);
  const first = segments.containing(selected.start - blockStart);
  const last = segments.containing(selected.end - blockStart - 1);
  const exampleSentence =
    first && last
      ? paragraph.slice(first.index, last.index + last.segment.length).trim()
      : anchor.quote;
  return {
    phrase: anchor.quote,
    phonetic: "",
    exampleSentence: exampleSentence.slice(0, 8000),
    meaning: "",
    anchor,
  };
}

export function readEntry(record: PluginRecord): Entry | null {
  if (record.schemaVersion !== SCHEMA_VERSION) return null;
  const { phrase, phonetic, exampleSentence, meaning, anchor } = record.data;
  if (
    typeof phrase !== "string" ||
    typeof exampleSentence !== "string" ||
    typeof meaning !== "string" ||
    !anchor ||
    typeof anchor !== "object" ||
    Array.isArray(anchor) ||
    typeof anchor.quote !== "string" ||
    typeof anchor.prefix !== "string" ||
    typeof anchor.suffix !== "string"
  )
    return null;
  return {
    phrase,
    phonetic: typeof phonetic === "string" ? phonetic : "",
    exampleSentence,
    meaning,
    anchor: {
      quote: anchor.quote,
      prefix: anchor.prefix,
      suffix: anchor.suffix,
    },
  };
}
