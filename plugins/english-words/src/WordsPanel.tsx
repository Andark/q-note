import { docIdOf, useApp } from "@lydie/plugin-api";
import type { PluginRecord, TabInfo } from "@lydie/plugin-api";
import { docText, rangeOf } from "@lydie/plugin-api/editor";
import {
  ArrowRightUpRegular,
  Button,
  DeleteRegular,
  Edit2Regular,
  EmptyState,
  LoadingState,
} from "@lydie/plugin-api/ui";
import { useState, useSyncExternalStore } from "react";

import { COLLECTION, readEntry } from "./entries.ts";
import type { Entry } from "./entries.ts";
import { refreshRecords, useRecords } from "./records.ts";
import type { WordsDialogProps } from "./WordsDialog.tsx";
import { editorFor, subscribeEditors } from "./WordsLayer.tsx";

export const WORDS_OVERLAY = "english-words.dialog";

export function WordsPanel({ activeTab }: { activeTab: TabInfo | null }) {
  const docId = docIdOf(activeTab?.path);
  if (!docId || !activeTab) {
    return (
      <EmptyState title="No document open" description="Open an article to see its saved words." />
    );
  }
  return <Entries key={docId} docId={docId} tabId={activeTab.id} />;
}

function Entries({ docId, tabId }: { docId: string; tabId: string }) {
  const app = useApp();
  const state = useRecords(docId);
  const editor = useSyncExternalStore(subscribeEditors, () => editorFor(tabId, docId));
  const [removing, setRemoving] = useState<string>();

  function jump(entry: Entry) {
    const range =
      editor && !editor.isDestroyed ? rangeOf(docText(editor.state.doc), entry.anchor) : null;
    if (!range || !editor) {
      app.notify({ title: "The original passage could not be found" });
      return;
    }
    editor.chain().focus().setTextSelection(range).scrollIntoView().run();
  }

  async function remove(record: PluginRecord, entry: Entry) {
    setRemoving(record.id);
    if (
      await app.confirm({
        message: `Delete “${entry.phrase}”?`,
        confirmLabel: "Delete",
        destructive: true,
      })
    ) {
      await app.workspaceRecords?.remove(COLLECTION, record.id).then(
        () => refreshRecords(docId),
        () => app.notify({ title: "Couldn’t delete the entry" }),
      );
    }
    setRemoving(undefined);
  }

  if (!state) return <LoadingState label="Loading English Words" />;
  if ("error" in state)
    return (
      <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
        <p role="alert">Couldn’t load the saved words.</p>
        <Button size="xs" variant="secondary" onPress={() => refreshRecords(docId)}>
          Retry
        </Button>
      </div>
    );
  if (state.records.length === 0)
    return (
      <EmptyState
        title="No saved words"
        description="Select text in this article and choose “Save word or phrase”."
      />
    );
  return (
    <ul
      className="flex flex-col divide-y divide-gray-950/10 px-3"
      aria-label="Saved words and phrases"
    >
      {state.records.map((record) => {
        const entry = readEntry(record);
        if (!entry)
          return (
            <li key={record.id} className="py-3 text-sm">
              This entry couldn’t be read.
            </li>
          );
        return (
          <li key={record.id} className="flex min-w-0 flex-col gap-1 py-3">
            <div className="flex items-start gap-2">
              <h3 className="min-w-0 flex-1 text-balance wrap-break-word text-base font-semibold text-blue-700">
                {entry.phrase}
              </h3>
              <div className="flex shrink-0 gap-1">
                {editor && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    className="text-gray-500"
                    aria-label="Jump to passage"
                    onPress={() => jump(entry)}
                  >
                    <ArrowRightUpRegular />
                  </Button>
                )}
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="text-gray-500"
                  aria-label="Edit"
                  isDisabled={!!removing}
                  onPress={() =>
                    app.overlays.open(WORDS_OVERLAY, {
                      docId,
                      id: record.id,
                      entry,
                    } satisfies WordsDialogProps)
                  }
                >
                  <Edit2Regular />
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="text-gray-500"
                  aria-label="Delete"
                  isDisabled={!!removing}
                  isPending={removing === record.id}
                  onPress={() => void remove(record, entry)}
                >
                  <DeleteRegular />
                </Button>
              </div>
            </div>
            {entry.phonetic && (
              <p className="wrap-break-word text-sm text-gray-600">{entry.phonetic}</p>
            )}
            {entry.meaning && (
              <p className="whitespace-pre-wrap wrap-break-word text-[0.8125rem] leading-normal text-gray-600">
                {entry.meaning}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
