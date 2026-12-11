import type { EditorOverlayProps } from "@lydie/plugin-api";
import {
  Decoration,
  DecorationSet,
  docText,
  Extension,
  Plugin,
  PluginKey,
  rangeOf,
} from "@lydie/plugin-api/editor";
import type { Editor } from "@lydie/plugin-api/editor";
import { Dialog, Heading, Popover } from "@lydie/plugin-api/ui";
import { useEffect, useMemo, useState } from "react";

import { readEntry } from "./entries.ts";
import { useRecords } from "./records.ts";

const wordsKey = new PluginKey<DecorationSet>("englishWords");

export const WordsExtension = Extension.create({
  name: "englishWords",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: wordsKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, previous) {
            const next = tr.getMeta(wordsKey) as DecorationSet | undefined;
            return next ?? (tr.docChanged ? previous.map(tr.mapping, tr.doc) : previous);
          },
        },
        props: { decorations: (state) => wordsKey.getState(state) },
      }),
    ];
  },
});

const editors = new Map<string, { editor: Editor; docId: string }>();
const listeners = new Set<() => void>();
export function subscribeEditors(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function editorFor(tabId: string, docId: string) {
  const active = editors.get(tabId);
  return active?.docId === docId ? active.editor : undefined;
}

export function WordsLayer({ editor, docId, tabId }: EditorOverlayProps) {
  const state = useRecords(docId);
  const records = state && "records" in state ? state.records : undefined;
  const entries = useMemo(
    () =>
      (records ?? []).flatMap((record) => {
        const entry = readEntry(record);
        return entry ? [{ ...entry, id: record.id }] : [];
      }),
    [records],
  );
  const [preview, setPreview] = useState<{ id: string; element: HTMLElement } | null>(null);

  useEffect(() => {
    if (!tabId) return;
    const current = { editor, docId };
    editors.set(tabId, current);
    for (const notify of listeners) notify();
    return () => {
      if (editors.get(tabId) !== current) return;
      editors.delete(tabId);
      for (const notify of listeners) notify();
    };
  }, [docId, editor, tabId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = () => {
      if (editor.isDestroyed) return;
      const doc = editor.state.doc;
      const text = entries.length ? docText(doc) : null;
      const marks = text
        ? entries.flatMap((entry) => {
            const range = rangeOf(text, entry.anchor);
            return range
              ? [
                  Decoration.inline(range.from, range.to, {
                    class:
                      "cursor-pointer rounded-[2px] underline decoration-dashed decoration-blue-500 underline-offset-4 focus-visible:outline-2 focus-visible:outline-blue-600",
                    "data-english-word": entry.id,
                    role: "button",
                    tabindex: "0",
                    "aria-label": entry.anchor.quote,
                    "aria-haspopup": "dialog",
                  }),
                ]
              : [];
          })
        : [];
      editor.view.dispatch(
        editor.state.tr
          .setMeta(wordsKey, DecorationSet.create(doc, marks))
          .setMeta("addToHistory", false),
      );
    };
    const schedule = () => {
      setPreview(null);
      clearTimeout(timer);
      // Mapping keeps existing underlines in place during typing. Look up the quotes once typing stops.
      timer = setTimeout(draw, 250);
    };
    draw();
    editor.on("update", schedule);
    return () => {
      clearTimeout(timer);
      editor.off("update", schedule);
    };
  }, [editor, entries]);

  useEffect(() => {
    const root = editor.view.dom;
    function activate(event: MouseEvent | KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const element =
        event.target instanceof HTMLElement
          ? event.target.closest<HTMLElement>("[data-english-word]")
          : null;
      const id = element?.dataset.englishWord;
      if (!element || !id) return;
      if (event instanceof MouseEvent) {
        if (
          event.detail > 1 ||
          (event.detail === 1 && root.ownerDocument.getSelection()?.isCollapsed === false)
        )
          return;
      } else if (
        event.repeat ||
        event.target !== element ||
        (event.key !== "Enter" && event.key !== " ")
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPreview({ id, element });
    }
    root.addEventListener("click", activate, true);
    root.addEventListener("keydown", activate, true);
    return () => {
      root.removeEventListener("click", activate, true);
      root.removeEventListener("keydown", activate, true);
    };
  }, [editor]);

  const entry = preview && entries.find((word) => word.id === preview.id);
  if (!entry || !preview) return null;
  return (
    <Popover
      triggerRef={{ current: preview.element }}
      isOpen
      isNonModal
      placement="bottom start"
      showArrow
      onOpenChange={(open) => {
        if (!open) setPreview(null);
      }}
      className="max-h-[50vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto"
    >
      <Dialog aria-label={entry.phrase} className="space-y-2 p-3 outline-none">
        <Heading slot="title" className="wrap-break-word text-sm font-medium text-gray-900">
          {entry.phrase}
        </Heading>
        {entry.phonetic && (
          <p className="wrap-break-word text-sm text-gray-600">{entry.phonetic}</p>
        )}
        {entry.meaning && (
          <p className="whitespace-pre-wrap wrap-break-word text-sm">{entry.meaning}</p>
        )}
        <blockquote className="whitespace-pre-wrap wrap-break-word text-sm text-gray-600">
          {entry.exampleSentence}
        </blockquote>
      </Dialog>
    </Popover>
  );
}
