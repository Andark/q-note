import { expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openSqliteWorkspace } from "./workspace-db.ts";

test("a note and its attached image survive closing and reopening a managed workspace", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "q-note-sqlite-"));
  const workspaceId = randomUUID();
  let host: Awaited<ReturnType<typeof openSqliteWorkspace>> | undefined;
  try {
    host = await openSqliteWorkspace({ dataDir, workspaceId, name: "Photo journal" });
    const note = await host.backend.ops.doc.create({ workspaceId, title: "A day outdoors" });
    const photo = await readFile(new URL("../../build/icons/16x16.png", import.meta.url));
    const attachment = await host.backend.attachments.add({
      workspaceId,
      documentId: note.id,
      filename: "photo.png",
      contentType: "image/png",
      data: photo,
    });
    const markdown = `A day outdoors.\n\n![Photo](attachment:${attachment.id})\n`;
    await host.backend.ops.doc.updateBody({ id: note.id, markdown });
    await host.close();

    host = await openSqliteWorkspace({ dataDir, workspaceId });
    const saved = await host.backend.ops.doc.get({ id: note.id });
    expect(saved.document.title).toBe("A day outdoors");
    expect(saved.body?.markdown).toBe(markdown);
    const savedAttachment = await host.backend.ops.attachment.get({ id: attachment.id });
    expect(savedAttachment.documentId).toBe(note.id);
    expect(savedAttachment.sha256).toBe(createHash("sha256").update(photo).digest("hex"));
    expect(await host.backend.readAttachment(attachment.id)).toEqual({
      data: new Uint8Array(photo),
      contentType: "image/png",
    });
  } finally {
    try {
      await host?.close();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  }
});

test("plugin records are isolated by plugin and article", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "q-note-plugin-records-"));
  const workspaceId = randomUUID();
  let host: Awaited<ReturnType<typeof openSqliteWorkspace>> | undefined;
  try {
    host = await openSqliteWorkspace({ dataDir, workspaceId, name: "Reading" });
    const { doc, pluginRecord } = host.backend.ops;
    const first = await doc.create({ workspaceId, title: "First article" });
    const other = await doc.create({ workspaceId, title: "Another article" });
    const collection = { pluginId: "english-words", collection: "entries" };
    const content = { documentId: first.id, schemaVersion: 1, data: { phrase: "call it a day" } };
    const saved = await pluginRecord.save({ ...collection, ...content });
    const unrelated = { ...collection, pluginId: "travel" };
    expect(await pluginRecord.list({ ...unrelated, documentId: first.id })).toEqual([]);
    expect(await pluginRecord.list({ ...collection, documentId: other.id })).toEqual([]);
    await expect(
      pluginRecord.save({ ...unrelated, ...content, id: saved.id }),
    ).rejects.toMatchObject({
      code: "not_found",
    });
    await pluginRecord.remove({ ...unrelated, id: saved.id });
    expect(await pluginRecord.list({ ...collection, documentId: first.id })).toEqual([saved]);
  } finally {
    try {
      await host?.close();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  }
});
