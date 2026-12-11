import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { backupWorkspace, restoreWorkspace } from "./workspace-backup.ts";
import { openSqliteWorkspace } from "./workspace-db.ts";

test("an open workspace backup restores its notes, photos and plugin records with the original IDs", async () => {
  const base = await mkdtemp(join(tmpdir(), "q-note-backup-"));
  const source = join(base, "source");
  const target = join(base, "target");
  const workspaceId = randomUUID();
  let original: Awaited<ReturnType<typeof openSqliteWorkspace>> | undefined;
  let restored: typeof original;
  try {
    original = await openSqliteWorkspace({ dataDir: source, workspaceId, name: "Photo journal" });
    const { ops, attachments } = original.backend;
    const parent = await ops.doc.create({ workspaceId, title: "Trip", markdown: "Our trip." });
    const child = await ops.doc.create({ workspaceId, parentId: parent.id, title: "Day one" });
    const coverBytes = await readFile(new URL("../../build/icons/16x16.png", import.meta.url));
    const photoBytes = await readFile(new URL("../../build/icons/32x32.png", import.meta.url));
    const cover = await attachments.add({
      workspaceId,
      documentId: parent.id,
      filename: "cover.png",
      contentType: "image/png",
      data: coverBytes,
    });
    const photo = await attachments.add({
      workspaceId,
      documentId: child.id,
      filename: "photo.png",
      contentType: "image/png",
      data: photoBytes,
    });
    await ops.doc.setProperties({
      id: parent.id,
      set: { icon: "🌄", cover: cover.filename, "cover-position": 32 },
    });
    const markdown = `Morning hike.\n\n![Photo](attachment:${photo.id})`;
    await ops.doc.updateBody({ id: child.id, markdown });

    const collection = { pluginId: "english-words", collection: "entries" };
    const word = await ops.pluginRecord.save({
      ...collection,
      documentId: child.id,
      schemaVersion: 1,
      data: { phrase: "hike", exampleSentence: "Morning hike.", meaning: "远足" },
    });
    const backup = await backupWorkspace(source, workspaceId, base);
    await ops.pluginRecord.remove({ ...collection, id: word.id });
    await ops.doc.updateBody({ id: child.id, markdown: "Edited after the backup" });

    expect(await restoreWorkspace(target, backup)).toEqual({
      id: workspaceId,
      name: "Photo journal",
    });
    restored = await openSqliteWorkspace({ dataDir: target, workspaceId });
    const parentCopy = await restored.backend.ops.doc.get({ id: parent.id });
    expect(parentCopy.body?.markdown).toBe("Our trip.");
    expect(parentCopy.document.properties).toMatchObject({
      icon: "🌄",
      cover: "cover.png",
      "cover-position": 32,
    });
    const childCopy = await restored.backend.ops.doc.get({ id: child.id });
    expect(childCopy.document.parentId).toBe(parent.id);
    expect(childCopy.body?.markdown).toBe(markdown);
    expect(
      await restored.backend.ops.pluginRecord.list({ ...collection, documentId: child.id }),
    ).toEqual([word]);
    const restoredCover = await restored.backend.ops.attachment.get({ id: cover.id });
    expect(restoredCover).toMatchObject({ filename: "cover.png", documentId: parent.id });
    const restoredPhoto = await restored.backend.ops.attachment.get({ id: photo.id });
    expect(restoredPhoto).toMatchObject({ filename: "photo.png", documentId: child.id });
    expect(await restored.backend.readAttachment(cover.id).then((file) => file?.data)).toEqual(
      new Uint8Array(coverBytes),
    );
    expect(await restored.backend.readAttachment(photo.id).then((file) => file?.data)).toEqual(
      new Uint8Array(photoBytes),
    );

    await expect(restoreWorkspace(target, backup)).rejects.toThrow("already exists");

    await writeFile(join(backup, "blobs", photo.sha256.slice(0, 2), photo.sha256), "corrupted");
    const cleanTarget = join(base, "clean");
    await expect(restoreWorkspace(cleanTarget, backup)).rejects.toThrow("damaged or incomplete");
    await expect(openSqliteWorkspace({ dataDir: cleanTarget, workspaceId })).rejects.toThrow(
      "ENOENT",
    );
  } finally {
    try {
      await Promise.all([original?.close(), restored?.close()]);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  }
});
