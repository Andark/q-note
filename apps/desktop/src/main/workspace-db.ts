// A managed local workspace. SQLite owns the notes and the blob directory holds attachment bytes.
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";

import {
  createEventHub,
  createLocalBackend,
  handledOperations,
  markdownExtract,
} from "@lydie/app/backend";
import { createRuntime, createSnapshotVersions } from "@lydie/runtime";
import type { Exports } from "@lydie/runtime";
import { queries } from "@lydie/store";
import { createDirectoryBlob, openNodeStore, unpackedAsar } from "@lydie/store/node";

type OpenSqliteWorkspaceOptions = {
  dataDir: string;
  workspaceId: string;
  // Supply a name to initialize a new workspace. Reopening uses the stored name.
  name?: string;
  exports?: Exports;
};

export async function openSqliteWorkspace(options: OpenSqliteWorkspaceOptions) {
  const { dataDir, workspaceId, name } = options;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(workspaceId)) {
    throw new Error("Invalid workspace ID");
  }
  const directory = join(dataDir, "workspaces", workspaceId);
  const path = join(directory, "workspace.sqlite");
  if (name === undefined) {
    if (!(await stat(path)).isFile()) throw new Error("Workspace database is not a file");
  } else {
    if (!name.trim()) throw new Error("Workspace name is required");
    await mkdir(directory, { recursive: true });
  }

  const store = await openNodeStore({
    path,
    mode: "local",
    workerUrl: unpackedAsar,
    workspacePluginRecords: true,
  });
  try {
    const [workspace] = await store.query(queries.workspace(workspaceId));
    if (!workspace) {
      if (name === undefined) throw new Error("Workspace identity is missing from the database");
      await store.workspaces.put({ id: workspaceId, name });
    }

    const blob = createDirectoryBlob(join(directory, "blobs"));
    const events = createEventHub();
    const runtime = createRuntime({
      ...store.ports,
      registry: handledOperations(),
      actor: { type: "user", id: "local" },
      blob,
      events: events.port,
      extract: markdownExtract,
      versions: createSnapshotVersions(store.versions),
      ...(options.exports ? { exports: options.exports } : {}),
    });
    const backend = createLocalBackend({
      store,
      runtime,
      blob,
      events,
      info: { workspaceId, persistent: true, workspacePluginRecords: true },
    });

    let closing: Promise<void> | undefined;
    return {
      workspaceId,
      runtime,
      backend,
      subscribe: events.subscribe,
      close() {
        return (closing ??= backend.close().finally(() => store.close()));
      },
    };
  } catch (error) {
    await store.close();
    throw error;
  }
}
