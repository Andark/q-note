import { definePlugin, useApp } from "@lydie/plugin-api";
import { Button, TextRegular } from "@lydie/plugin-api/ui";

import { capture } from "./entries.ts";
import { WordsDialog } from "./WordsDialog.tsx";
import type { WordsDialogProps } from "./WordsDialog.tsx";
import { WordsExtension, WordsLayer } from "./WordsLayer.tsx";
import { WORDS_OVERLAY, WordsPanel } from "./WordsPanel.tsx";

const PANEL_ID = "english-words";

function ReviewButton() {
  const app = useApp();
  return (
    <Button size="xs" variant="ghost" onPress={() => app.panels.show(PANEL_ID)}>
      English Words
    </Button>
  );
}

export const englishWordsPlugin = definePlugin({
  id: "english-words",
  name: "English Words",
  description: "Save words and phrases from an article and review them with their examples.",
  activate(ctx) {
    if (!ctx.app.workspaceRecords) return;
    ctx.overlays.register({ id: WORDS_OVERLAY, component: WordsDialog });
    ctx.panels.register({
      id: PANEL_ID,
      title: "English Words",
      order: 25,
      component: WordsPanel,
    });
    ctx.documents.register({
      id: "english-words.review",
      slot: "actions",
      order: 6,
      component: ReviewButton,
    });
    ctx.editor.register({
      extensions: () => [WordsExtension],
      overlay: WordsLayer,
      selectionActions: [
        {
          id: "save-english-word",
          label: "Save word or phrase",
          icon: <TextRegular />,
          run(editor, { docId }) {
            const entry = capture(editor);
            if (!entry) {
              ctx.app.notify({ title: "Select a word or a short phrase" });
              return;
            }
            ctx.app.overlays.open(WORDS_OVERLAY, { docId, entry } satisfies WordsDialogProps);
          },
        },
      ],
    });
  },
});
