import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";

import type { RecentFolder } from "@lydie/platform";

// Only inspect folders already granted by the person. Never prune automatically: a drive may
// simply be disconnected. Forgetting a recent entry is a separate, metadata-only action.
export async function recentFolderStatus(folder: RecentFolder): Promise<RecentFolder> {
  try {
    const entry = await stat(folder.id);
    if (!entry.isDirectory()) return { ...folder, status: "missing" };
    await access(folder.id, constants.R_OK | constants.X_OK);
    return { ...folder, status: "available" };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return {
      ...folder,
      status: code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unavailable",
    };
  }
}
