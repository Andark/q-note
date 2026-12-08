# Q.Note differences and upstream sync

Q.Note builds on Lydie. Adopt useful upstream improvements while preserving the differences below.

## Intentional differences

| Area | Keep | Main locations |
| --- | --- | --- |
| Identity | Project/repository `q-note`; product **Q.Note**; app ID `com.qhouse.q-note`; scheme `q-note://`; macOS profile `~/Library/Application Support/q-note` (`q-note Dev` in development). Changes require an explicit migration decision. | `apps/desktop/electron-builder.config.ts`, `src/main/index.ts` and `src/shared/bootstrap.ts` within that app |
| Icons | Approved landscape artwork, light/dark variants, macOS rounded tile with transparent padding, and theme-aware Dock icon. Regenerate with `bun --filter=@lydie/desktop run build:icons`. | `apps/desktop/build/branding/`, desktop icon scripts |
| Workspaces | Saved local folder paths/status, refresh, and file-preserving removal from history and the menu. Active workspace removal is disabled. Keep this feature in Q.Note for now. | `plugins/settings/src/pages/Workspaces.tsx`, plugin API/host, desktop folder handlers, account switcher |
| Agent chats | Opt-in desktop folder chats via `VITE_LYDIE_CHATS=1`; preserve environment/setup instructions. | `apps/web/src/plugins.ts`, `apps/web/.env.example`, `README.md` |
| Presentation | Q.Note beta/lock-screen labels; tab list bottom margin `-1px`. | `Sidebar.tsx`, `AppLock.tsx`, `LayoutView.tsx` |
| Updates | Feed disabled by default; configure deliberately through `LYDIE_UPDATE_REPO` or `LYDIE_UPDATE_URL`. | Desktop builder config |

Keep upstream licences, copyright, `@lydie/*` names and file formats. Rebranding does not create a
hosted backend; validate server compatibility with our custom authentication Origin.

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
   Run relevant browser/desktop regressions and check affected Q.Note differences with isolated
   data. Back up real notes before trying storage/file-bridge changes. Build success does not prove
   real hosted sign-in works.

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
