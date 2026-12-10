// A backup is a directory with a manifest, a consistent SQLite snapshot and its referenced blobs.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { queries } from "@lydie/store";
import {
  backupNodeDatabase,
  checkLocalDatabaseBackup,
  openNodeStore,
  unpackedAsar,
} from "@lydie/store/node";
import { z } from "zod";

const manifestSchema = z.object({
  format: z.literal("q-note-workspace"),
  version: z.literal(1),
  workspaceId: z.uuid(),
});

async function requireFile(path: string) {
  if (!(await lstat(path)).isFile()) throw new Error("The backup must contain regular files");
}

async function requireDirectory(path: string) {
  if (!(await lstat(path)).isDirectory())
    throw new Error("The backup must contain regular folders");
}

async function ensureAbsent(path: string) {
  try {
    await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  throw new Error(
    "This workspace already exists in this profile. Restore into another profile to keep both copies.",
  );
}

async function copySnapshotBlobs(source: string, destination: string, workspaceId: string) {
  const path = join(destination, "workspace.sqlite");
  checkLocalDatabaseBackup(path);
  const store = await openNodeStore({ path, mode: "local", workerUrl: unpackedAsar });
  const { workspace, attachments } = await (async () => {
    try {
      const [workspace] = await store.query(queries.workspace(workspaceId));
      if (!workspace) throw new Error("The backup database does not match its manifest");
      const attachments = await store.query(
        queries.attachments(workspaceId, { includeDeleted: true }),
      );
      return { workspace, attachments };
    } finally {
      await store.close();
    }
  })();
  for (const sha of new Set(attachments.map((item) => item.sha256))) {
    if (!/^[a-f0-9]{64}$/.test(sha)) throw new Error("Invalid attachment hash in backup");
    const shard = sha.slice(0, 2);
    const fromRoot = join(source, "blobs");
    const from = join(fromRoot, shard, sha);
    const toDir = join(destination, "blobs", shard);
    const to = join(toDir, sha);
    await requireDirectory(fromRoot);
    await requireDirectory(join(fromRoot, shard));
    await requireFile(from);
    await mkdir(toDir, { recursive: true });
    await copyFile(from, to);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(to)) hash.update(chunk);
    if (hash.digest("hex") !== sha) throw new Error("An attachment is damaged or incomplete");
  }
  return { id: workspaceId, name: workspace.name };
}

export async function backupWorkspace(dataDir: string, workspaceId: string, parent: string) {
  const manifest = manifestSchema.parse({ format: "q-note-workspace", version: 1, workspaceId });
  const source = join(dataDir, "workspaces", workspaceId);
  const staging = await mkdtemp(join(parent, ".q-note-backup-"));
  try {
    await backupNodeDatabase(join(source, "workspace.sqlite"), join(staging, "workspace.sqlite"));
    await copySnapshotBlobs(source, staging, workspaceId);
    await writeFile(join(staging, "backup.json"), JSON.stringify(manifest));
    const target = join(
      parent,
      `Q.Note backup ${new Date().toISOString().slice(0, 10)} ${randomUUID()}`,
    );
    await rename(staging, target);
    return target;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function restoreWorkspace(dataDir: string, source: string) {
  const manifestPath = join(source, "backup.json");
  await requireFile(manifestPath);
  if ((await lstat(manifestPath)).size > 4096) throw new Error("Invalid Q.Note backup manifest");
  const { workspaceId } = manifestSchema.parse(JSON.parse(await readFile(manifestPath, "utf8")));
  const root = join(dataDir, "workspaces");
  const target = join(root, workspaceId);
  await ensureAbsent(target);
  const snapshot = join(source, "workspace.sqlite");
  await requireFile(snapshot);
  await mkdir(root, { recursive: true });
  const staging = await mkdtemp(join(root, ".restore-"));
  try {
    await copyFile(snapshot, join(staging, "workspace.sqlite"));
    const workspace = await copySnapshotBlobs(source, staging, workspaceId);
    await rename(staging, target);
    return workspace;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
