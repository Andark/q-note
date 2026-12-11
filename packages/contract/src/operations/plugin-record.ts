import { z } from "zod";

import { defineOperation, defineQuery } from "../define.ts";
import { Uuid } from "../entities.ts";

const name = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9][a-z0-9._-]*$/);
const namespace = { pluginId: name, collection: name };
const data = z
  .record(z.string(), z.json())
  .refine(
    (value) => JSON.stringify(value).length <= 64 * 1024,
    "Plugin records may contain up to 64 Ki UTF-16 code units of JSON",
  );
const content = {
  documentId: Uuid.nullable(),
  schemaVersion: z.int().positive(),
  data,
};

const record = z.object({
  ...content,
  id: Uuid,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PluginRecord = z.infer<typeof record>;

const internal = { reason: "Workspace storage for installed plugins." };

export const pluginRecordList = defineQuery({
  id: "pluginRecord.list",
  summary: "List workspace plugin records",
  input: z.object({ ...namespace, documentId: Uuid.nullable().optional() }),
  output: z.array(record),
  scopes: ["docs:read"],
  internal,
});

export const pluginRecordSave = defineOperation({
  id: "pluginRecord.save",
  summary: "Save a workspace plugin record",
  input: z.object({ ...namespace, ...content, id: Uuid.optional() }),
  output: record,
  scopes: ["docs:write"],
  destructive: true,
  idempotent: false,
  undo: { none: "Saving an edit replaces the previous plugin record." },
  internal,
});

export const pluginRecordRemove = defineOperation({
  id: "pluginRecord.remove",
  summary: "Delete a workspace plugin record",
  input: z.object({ ...namespace, id: Uuid }),
  output: z.object({ id: Uuid }),
  scopes: ["docs:write"],
  destructive: true,
  idempotent: true,
  undo: { none: "Deleting a plugin record is permanent." },
  internal,
});
