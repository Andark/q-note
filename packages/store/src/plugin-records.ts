import type { PluginRecord } from "@lydie/contract";
import type { PluginRecordsRead, PluginRecordsWrite } from "@lydie/runtime";
import type { LockContext } from "@powersync/common";

type Row = {
  record_id: string;
  document_id: string | null;
  schema_version: number;
  data_json: string;
  created_at: string;
  updated_at: string;
};

function decode(row: Row): PluginRecord {
  return {
    id: row.record_id,
    documentId: row.document_id,
    schemaVersion: row.schema_version,
    data: JSON.parse(row.data_json) as PluginRecord["data"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function pluginRecords(tx: LockContext): PluginRecordsRead & PluginRecordsWrite {
  return {
    async list(pluginId, collection, documentId) {
      const rows = await tx.getAll<Row>(
        `SELECT r.* FROM plugin_records r
         WHERE r.plugin_id = ? AND r.collection = ?
           ${documentId === undefined ? "" : "AND r.document_id IS ?"}
           AND (r.document_id IS NULL OR EXISTS (
             SELECT 1 FROM documents d WHERE d.id = r.document_id AND d.deleted_at IS NULL
           ))
         ORDER BY r.created_at DESC, r.record_id DESC`,
        documentId === undefined ? [pluginId, collection] : [pluginId, collection, documentId],
      );
      return rows.map(decode);
    },
    async get(pluginId, collection, id) {
      const row = await tx.getOptional<Row>(
        "SELECT * FROM plugin_records WHERE plugin_id = ? AND collection = ? AND record_id = ?",
        [pluginId, collection, id],
      );
      return row ? decode(row) : null;
    },
    async save(pluginId, collection, record) {
      await tx.execute(
        `INSERT INTO plugin_records
           (plugin_id, collection, record_id, document_id, schema_version, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (plugin_id, collection, record_id) DO UPDATE SET
           schema_version = excluded.schema_version, data_json = excluded.data_json,
           updated_at = excluded.updated_at`,
        [
          pluginId,
          collection,
          record.id,
          record.documentId,
          record.schemaVersion,
          JSON.stringify(record.data),
          record.createdAt,
          record.updatedAt,
        ],
      );
    },
    async remove(pluginId, collection, id) {
      await tx.execute(
        "DELETE FROM plugin_records WHERE plugin_id = ? AND collection = ? AND record_id = ?",
        [pluginId, collection, id],
      );
    },
  };
}
