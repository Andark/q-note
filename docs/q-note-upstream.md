# Q.Note differences and upstream sync

Q.Note builds on Lydie. Adopt useful upstream improvements while preserving the differences below.

## Intentional differences

| Area | Keep | Main locations |
| --- | --- | --- |
| Identity | Project/repository `q-note`; product **Q.Note**; app ID `com.qhouse.q-note`; scheme `q-note://`; macOS profile `~/Library/Application Support/QNote` (`QNote Dev` in development). Changes require an explicit migration decision. | `apps/desktop/electron-builder.config.ts`, `src/main/index.ts` and `src/shared/bootstrap.ts` within that app |
| Icons | Approved landscape artwork, light/dark variants, macOS rounded tile with transparent padding, and theme-aware Dock icon. Regenerate with `bun --filter=@lydie/desktop run build:icons`. | `apps/desktop/build/branding/`, desktop icon scripts |
| Workspaces | Saved local folder paths/status, refresh, and file-preserving removal from history and the menu. Active workspace removal is disabled. Keep this feature in Q.Note for now. | `plugins/settings/src/pages/Workspaces.tsx`, plugin API/host, desktop folder handlers, account switcher |
| SQLite workspaces | Keep SQLite workspaces alongside Markdown folders. The desktop picker creates and reopens them, the workspace menu switches between the two kinds, and Settings → Workspaces lists both. Each SQLite workspace has its own authoritative `workspaces/<workspace-id>/workspace.sqlite` and managed `blobs/` directory in Q.Note’s local app data. Keep the live database outside folders synced by iCloud Drive or other file sync services. | `apps/desktop/src/main/workspace-db.ts`, desktop window and state handling, `apps/web/src/DesktopStart.tsx`, `plugins/settings/src/pages/Workspaces.tsx` |
| SQLite backup and restore | Settings → Import and export makes a consistent database snapshot and copies its referenced attachment bytes. Restore is available from Settings and the desktop picker. Preserve workspace and document IDs, check attachment hashes, and refuse to overwrite an existing workspace. Markdown export remains available for portable content. | `apps/desktop/src/main/workspace-backup.ts`, `packages/store/src/node.ts`, `plugins/settings/src/pages/ImportExport.tsx` |
| Agent chats | Opt-in agent chats for desktop Markdown folders and SQLite workspaces via `VITE_LYDIE_CHATS=1`. Each chat uses a local MCP server bound to its workspace. | `apps/web/src/plugins.ts`, `apps/web/.env.example`, `apps/desktop/src/main/agents.ts` |
| Presentation | Q.Note beta/lock-screen labels; tab list bottom margin `-1px`. | `Sidebar.tsx`, `AppLock.tsx`, `LayoutView.tsx` |
| Updates | Feed disabled by default; configure deliberately through `LYDIE_UPDATE_REPO` or `LYDIE_UPDATE_URL`. | Desktop builder config |

Keep upstream licences, copyright, `@lydie/*` names and file formats. Rebranding does not create a
hosted backend; validate server compatibility with our custom authentication Origin.

The transition from the old `q-note` profile uses a fresh installation and explicit import.
Export notes and attachments from the old app, then import the Markdown ZIP into a new SQLite
workspace in the new app. Keep the old profile and source folder until the imported copy is verified.

The image-paste fix now comes from upstream (#131). Keep our overlapping-paste/content/reload
regression; the original proposal patch in `docs/bugs/` is historical, not something to reapply.

## Development habits

Prefer plugins and small API extensions over scattered core edits. The plugin API is experimental,
so isolation reduces conflicts without guaranteeing compatibility. Keep independent features,
branding and fixes in separate commits. Update this guide for new intentional differences. Offer
broadly useful fixes upstream separately when we decide to contribute them.

## Sync workflow

Review at development checkpoints; prioritize urgent security/data-loss fixes. Ahead/behind counts
measure history, not quality. GitHub compares remote branches, so local merges appear after pushing.
`origin` is `Andark/q-note`; `upstream` is `lydiehq/lydie`.

1. Start with a clean working tree. Commit or safely set aside unfinished work. Review new commits:

   ```bash
   git status
   git fetch origin
   git switch main
   git merge --ff-only origin/main
   git fetch upstream
   git log --oneline HEAD..upstream/main
   git diff --stat HEAD...upstream/main
   ```

   An empty log means upstream is already included locally. If fast-forwarding fails, inspect
   divergence; do not reset or force-push.

2. Merge on a temporary branch (replace the date with an unused name):

   ```bash
   git switch -c codex/sync-lydie-YYYYMMDD
   git merge --no-commit --no-ff upstream/main
   ```

   Review automatic merges and conflicts against the table. Prefer equivalent upstream fixes while
   retaining useful regressions. Stage resolved files individually; never accept all ours/theirs
   blindly. `git merge --abort` abandons the uncommitted merge. If already up to date, no merge
   commit is needed. Use merges normally; reserve cherry-picks for isolated urgent fixes.

3. Test before completing, from the repository root:

   ```bash
   bun run check
   bun run check:generated
   bun --filter=@lydie/desktop run dist:mac
   codesign --verify --deep --strict "apps/desktop/dist/mac-arm64/Q.Note.app"
   bun apps/desktop/scripts/smoke.ts "apps/desktop/dist/mac-arm64/Q.Note.app/Contents/MacOS/Q.Note"
   ```

   Use the required Bun toolchain; lint currently needs a suitable canary. Record blocked checks.
   Run the workspace regressions below before fast-forwarding `main`. Run other browser and
   desktop regressions for the features affected by the merge. Use isolated profiles and temporary
   workspaces. Back up real notes before trying storage or file-bridge changes against them.
   Build success does not prove real hosted sign-in works.

4. Review/stage tested follow-ups and finish:

   ```bash
   git diff --cached --check
   git diff --cached
   git commit
   git switch main
   git merge --ff-only codex/sync-lydie-YYYYMMDD
   ```

   Push with `git push origin main` when requested. Installation and upstream submissions are
   separate requested actions. Report the merged revision, validation results, and install/push status.

## Workspace regression tests after an upstream merge

Run the focused storage and Settings tests from the repository root:

```bash
(cd apps/desktop && bun test src/main/workspace-db.test.ts src/main/workspace-backup.test.ts src/main/state-store.test.ts)
(cd plugins/settings && bun test src/pages/Workspaces.test.tsx)
```

These check note and image persistence after reopening, restoration of parent and child notes,
icon and cover properties, and the exact bytes of the cover and inline image. They also check
that restore rejects an existing workspace or a damaged attachment, and that Settings lists
SQLite workspaces alongside folders.

Build the desktop test app and run the focused Electron suite:

```bash
bun --filter=@lydie/web run build:e2e:desktop &&
bun --filter=@lydie/desktop run build:shell &&
(cd apps/desktop && bun test --timeout 60000 ./e2e/restore.e2e.ts)
```

The Electron suite checks creation from the picker, reopening from Recent and after quitting,
switching from a Markdown folder to SQLite, and backup and restore through Settings. It also checks
reopening Markdown folders and reporting a missing one. The suite skips if the test web build is
missing, so verify that the tests actually ran.
