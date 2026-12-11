import { useApp } from "@lydie/plugin-api";
import type { PluginRecord } from "@lydie/plugin-api";
import { useEffect, useState } from "react";

import { COLLECTION } from "./entries.ts";

type RecordState = { records: PluginRecord[] } | { error: true };
const subscribers = new Set<(docId: string) => void>();

export function refreshRecords(docId: string) {
  for (const listener of subscribers) listener(docId);
}

export function useRecords(docId: string) {
  const storage = useApp().workspaceRecords;
  const [result, setResult] = useState<{ docId: string; state: RecordState }>();

  useEffect(() => {
    if (!storage) return;
    let generation = 0;
    const reload = (id: string) => {
      if (id !== docId) return;
      generation += 1;
      const current = generation;
      void storage.list(COLLECTION, docId).then(
        (records) => {
          if (current === generation) setResult({ docId, state: { records } });
        },
        () => {
          if (current === generation) setResult({ docId, state: { error: true } });
        },
      );
    };
    subscribers.add(reload);
    reload(docId);
    return () => {
      generation += 1;
      subscribers.delete(reload);
    };
  }, [docId, storage]);

  return result?.docId === docId ? result.state : undefined;
}
