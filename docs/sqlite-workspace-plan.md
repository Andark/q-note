# SQLite workspace: weekend plan

Status: planning only. Branch: `codex/sqlite-workspace`. No storage implementation or migration yet.

## Goal and boundaries

Add an optional desktop **managed workspace**: SQLite holds note content and structure, and an
app-managed attachments directory holds images/files. Keep the existing Markdown-folder provider
available and unchanged. This is a second workspace provider using the existing database engine.

Work only with temporary profiles and sample notes first. Do not convert, move, delete, or point
experiments at our everyday Markdown workspace. Do not merge into `main`, push, or replace the
installed app until requested. Encryption, iCloud/CloudKit, collaboration, and mobile are later work.
Database storage alone does not encrypt notes or provide sync.

## Implementation steps

1. **Trace and choose the seam.** Start with the browser's database-only composition in
   `apps/web/src/compose-browser.ts`, the desktop composition/vault lifecycle, and the workspace
   scope types. Reuse `openNodeStore` and `createDirectoryBlob` from `packages/store/src/node.ts`,
   the runtime, and shared backend. Keep SQL in `@lydie/store` and filesystem access out of UI code.
   Define provider capabilities rather than treating every local workspace as a folder.

2. **Create and reopen an isolated workspace.** Give it a stable workspace ID and explicit storage
   location independent of the Markdown-folder index/cache. Provision workspace metadata, database,
   attachments and history, with safe shutdown and versioned migrations. The database is primary
   storage: it must never be discarded as a rebuildable folder cache. Do not attach the Markdown
   file bridge or watcher to this provider.

3. **Connect normal editing and workspace management.** Support create/edit/rename/move/trash/restore,
   search, links, and image/file embeds through the existing operations. Add a provider choice to
   workspace creation and show type/location in Settings → Workspaces. Distinguish forgetting a
   recent entry from deleting managed data; offer no destructive workspace deletion in the first
   slice. Explicitly hide or mark unsupported folder settings, agents, and MCP until their lifecycle
   is wired; preserve their current behavior in Markdown workspaces.

4. **Make data portable and recoverable.** Provide Markdown export with attachments and a consistent
   backup/restore covering the database, attachment bytes and required metadata/history. Verify the
   existing export operations before reusing them. Prefer copy/import into a new managed workspace;
   leave source Markdown files untouched. Cross-provider live mirroring is outside this first slice.

## Acceptance checks

- Create a managed workspace, edit a note, quit and reopen: text, hierarchy and links survive.
- Paste different images with identical names: their content stays distinct after reopening;
  attachments remain readable. Exercise undo and trash/restore.
- Restore a backup into a fresh profile and inspect content/attachments; export usable Markdown.
- Switch between managed and sample Markdown workspaces. Verify file watching and file-preserving
  history removal still work for Markdown, without altering the real workspace.
- Test with real temporary SQLite storage. Cover interrupted writes, missing attachment bytes, and
  newer-schema refusal as the implementation introduces these paths. Run relevant package tests,
  type checks, boundary/generated checks, and desktop build/smoke checks; record unavailable checks.

## Weekend checkpoint

Aim first for one managed workspace that saves and reopens reliably; this is an experiment, not a
promise to finish every step in one weekend. Keep using Markdown for daily notes until backup,
restore, export and both providers pass acceptance. Record decisions and remaining limitations here
before considering a merge. Keep provider work and unrelated branding/upstream fixes in separate commits.
