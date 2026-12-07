import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { recentFolderStatus } from "./recent-folders.ts";
import { StateStore } from "./state-store.ts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

test("reports existing, missing and replaced folders without pruning history; forgetting preserves notes", async () => {
  const root = await mkdtemp(join(tmpdir(), "q-note-folders-"));
  roots.push(root);
  const notes = join(root, "QNote");
  await mkdir(notes);
  const note = join(notes, "Note.md");
  await writeFile(note, "Keep my note");
  const missing = join(root, "QNotes");
  const file = join(root, "not-a-folder");
  await writeFile(file, "file");
  const state = new StateStore(join(root, "state.json"));
  for (const id of [notes, missing, file]) state.addRecent({ id, name: id.split(/[\\/]/).at(-1)! });
  const result = await Promise.all(state.recentFolders().map(recentFolderStatus));
  expect(result.find((entry) => entry.id === notes)?.status).toBe("available");
  expect(result.find((entry) => entry.id === missing)?.status).toBe("missing");
  expect(result.find((entry) => entry.id === file)?.status).toBe("missing");
  expect(state.recentFolders()).toHaveLength(3);
  state.forgetRecent(notes);
  state.forgetRecent(missing);
  await state.flush();
  expect(await readFile(note, "utf8")).toBe("Keep my note");
  expect(new StateStore(join(root, "state.json")).recentFolders().map((entry) => entry.id)).toEqual(
    [file],
  );
});
