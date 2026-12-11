import { LydieError } from "@lydie/contract";
import type { Operations } from "@lydie/contract";

import type { Handlers } from "../runtime.ts";
import { requireLive, unsupported } from "./doc.ts";

export const pluginRecordHandlers: Handlers<Operations> = {
  async "pluginRecord.list"(ctx, { pluginId, collection, documentId }) {
    const records = ctx.tx.pluginRecords ?? unsupported("Workspace plugin storage");
    if (documentId) await requireLive(ctx.tx, documentId);
    return records.list(pluginId, collection, documentId);
  },
  async "pluginRecord.save"(ctx, { pluginId, collection, id, ...content }) {
    const records = ctx.tx.pluginRecords ?? unsupported("Workspace plugin storage");
    if (content.documentId) await requireLive(ctx.tx, content.documentId);
    const previous = id ? await records.get(pluginId, collection, id) : null;
    if (id && !previous) throw new LydieError("not_found", "Plugin record no longer exists");
    if (previous && previous.documentId !== content.documentId) {
      throw new LydieError("invalid_input", "A plugin record cannot move to another document");
    }
    if (previous && previous.schemaVersion > content.schemaVersion) {
      throw new LydieError("conflict", "The record was saved by a newer plugin version");
    }
    const record = {
      ...content,
      id: id ?? ctx.ids.uuid(),
      createdAt: previous?.createdAt ?? ctx.now,
      updatedAt: ctx.now,
    };
    await records.save(pluginId, collection, record);
    return record;
  },
  async "pluginRecord.remove"(ctx, { pluginId, collection, id }) {
    const records = ctx.tx.pluginRecords ?? unsupported("Workspace plugin storage");
    await records.remove(pluginId, collection, id);
    return { id };
  },
};
