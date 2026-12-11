import { useApp } from "@lydie/plugin-api";
import { Button, Dialog, Heading, Modal, TextField } from "@lydie/plugin-api/ui";
import { useState } from "react";

import { COLLECTION, MAX_MEANING, MAX_PHONETIC, MAX_PHRASE, SCHEMA_VERSION } from "./entries.ts";
import type { Entry } from "./entries.ts";
import { refreshRecords } from "./records.ts";

export type WordsDialogProps = { docId: string; entry: Entry; id?: string };

type Draft = { id?: string; entry: Entry };

export function WordsDialog({ close, props }: { close: () => void; props: unknown }) {
  const draft = props as WordsDialogProps;
  const storage = useApp().workspaceRecords;
  const [busy, setBusy] = useState(false);
  if (!storage) return null;
  return (
    <Modal
      isOpen
      isDismissable={!busy}
      isKeyboardDismissDisabled={busy}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      size="lg"
    >
      <Dialog className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-auto p-5 outline-none">
        <Heading slot="title" className="text-base font-medium text-gray-900">
          {draft.id ? "Edit word or phrase" : "Save word or phrase"}
        </Heading>
        <EntryForm
          key={draft.id ?? draft.docId}
          draft={draft}
          busy={busy}
          setBusy={setBusy}
          cancel={close}
          save={async (data) => {
            await storage.save(COLLECTION, {
              ...(draft.id ? { id: draft.id } : {}),
              documentId: draft.docId,
              schemaVersion: SCHEMA_VERSION,
              data,
            });
            refreshRecords(draft.docId);
            close();
          }}
        />
      </Dialog>
    </Modal>
  );
}

function EntryForm({
  draft,
  busy,
  setBusy,
  cancel,
  save,
}: {
  draft: Draft;
  busy: boolean;
  setBusy: (value: boolean) => void;
  cancel: () => void;
  save: (entry: Entry) => Promise<void>;
}) {
  const [phrase, setPhrase] = useState(draft.entry.phrase);
  const [phonetic, setPhonetic] = useState(draft.entry.phonetic);
  const [meaning, setMeaning] = useState(draft.entry.meaning);
  const [error, setError] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !phrase.trim()) return;
        setError(false);
        setBusy(true);
        void save({
          ...draft.entry,
          phrase: phrase.trim(),
          phonetic: phonetic.trim(),
          meaning: meaning.trim(),
        })
          .catch(() => setError(true))
          .finally(() => setBusy(false));
      }}
    >
      <TextField
        label="Word or phrase"
        value={phrase}
        onChange={setPhrase}
        isRequired
        maxLength={MAX_PHRASE}
        isReadOnly={busy}
      />
      <TextField
        label="Phonetic notation (optional)"
        name="phonetic"
        value={phonetic}
        onChange={setPhonetic}
        maxLength={MAX_PHONETIC}
        autoComplete="off"
        autoCorrect="off"
        spellCheck="false"
        isReadOnly={busy}
      />
      <blockquote className="whitespace-pre-wrap wrap-break-word border-l-2 border-gray-950/15 pl-3 text-sm text-gray-700">
        {draft.entry.exampleSentence}
      </blockquote>
      <TextField
        autoFocus
        label="Meaning or translation (optional)"
        value={meaning}
        onChange={setMeaning}
        maxLength={MAX_MEANING}
        textarea
        isReadOnly={busy}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600">
          Couldn’t save this entry. Try again.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary" onPress={cancel} isDisabled={busy}>
          Cancel
        </Button>
        <Button size="sm" type="submit" isDisabled={!phrase.trim()} isPending={busy}>
          Save
        </Button>
      </div>
    </form>
  );
}
