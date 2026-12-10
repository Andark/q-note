import { useApp } from "@lydie/plugin-api";
import type { AppApi } from "@lydie/plugin-api";
import {
  Button,
  SettingsCard,
  SettingsCardEmpty,
  SettingsListItem,
  SettingsSection,
} from "@lydie/plugin-api/ui";
import { useEffect, useState } from "react";

type Folder = Awaited<ReturnType<NonNullable<AppApi["workspaceFolders"]>["list"]>>[number];
type DatabaseWorkspace = { id: string; name: string };
const labels = { available: "Available", missing: "Missing", unavailable: "Unavailable" };

export function WorkspacesPage() {
  const api = useApp().workspaceFolders;
  const [folders, setFolders] = useState<Folder[]>([]);
  const [databases, setDatabases] = useState<DatabaseWorkspace[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("Loading workspaces…");
  useEffect(() => {
    let live = true;
    if (!api) return;
    Promise.all([api.list(), api.databaseWorkspaces?.list() ?? []])
      .then(([list, savedDatabases]) => {
        if (live) {
          setFolders(list);
          setDatabases(savedDatabases);
          setMessage("");
          setLoading(false);
        }
      })
      .catch(() => {
        if (live) {
          setError("Could not load workspaces. Try refreshing the list.");
          setMessage("");
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [api]);
  if (!api) return null;
  function refresh() {
    setBusy(true);
    setError(null);
    return Promise.all([api!.list(), api!.databaseWorkspaces?.list() ?? []])
      .then(([list, savedDatabases]) => {
        setFolders(list);
        setDatabases(savedDatabases);
        setMessage("Workspace status updated.");
      })
      .catch(() => setError("Could not refresh workspaces. Try again."))
      .finally(() => setBusy(false));
  }
  function forget(folder: Folder) {
    setBusy(true);
    setError(null);
    return api!
      .forget(folder.id)
      .then(() => {
        setFolders((list) => list.filter((entry) => entry.id !== folder.id));
        setMessage(`${folder.name} removed from the list. Files were kept.`);
      })
      .catch(() => setError(`Could not remove ${folder.name} from the list. Try again.`))
      .finally(() => setBusy(false));
  }
  return (
    <SettingsSection
      title="Local workspaces"
      actions={
        <Button
          variant="secondary"
          size="sm"
          isDisabled={busy || loading}
          onPress={() => void refresh()}
        >
          Refresh status
        </Button>
      }
      description="SQLite workspaces and Markdown folders on this device. You can remove a folder from this list and keep its files."
    >
      <p role="status" className="text-sm text-gray-500">
        {message}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <SettingsCard>
        {databases.map((workspace) => (
          <SettingsListItem
            key={workspace.id}
            title={workspace.name}
            note={
              workspace.id === api.databaseWorkspaces?.currentId
                ? "Current · SQLite workspace"
                : "SQLite workspace"
            }
          />
        ))}
        {folders.map((folder) => {
          const current = folder.id === api.currentId;
          return (
            <SettingsListItem
              key={folder.id}
              title={folder.name}
              note={
                <div className="space-y-1 text-xs text-gray-500">
                  <p className="break-all select-text">{folder.path ?? folder.id}</p>
                  <p>
                    {current ? "Current · " : ""}
                    {folder.status ? labels[folder.status] : "Status unknown"}
                  </p>
                </div>
              }
              trailing={
                <Button
                  variant="secondary"
                  size="xs"
                  aria-label={`Remove ${folder.name} from the list`}
                  isDisabled={busy || loading || current}
                  onPress={() => void forget(folder)}
                >
                  Remove from list
                </Button>
              }
            />
          );
        })}
        {folders.length === 0 && databases.length === 0 && !loading && !error && (
          <SettingsCardEmpty>No saved workspaces.</SettingsCardEmpty>
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
