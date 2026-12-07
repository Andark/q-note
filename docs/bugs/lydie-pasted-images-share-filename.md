# Bug report: pasting a new image changes earlier images with the same filename

Status: [Lydie issue #128](https://github.com/lydiehq/lydie/issues/128) was fixed upstream by [PR #131](https://github.com/lydiehq/lydie/pull/131), commit `f20ade70`. Q.Note now uses that upstream implementation, retaining its distinct-image/overlapping-paste browser regression. The patch below records our original proposal; it is not the current implementation.

## Summary

In a local-folder workspace, pasting different browser images that arrive with the same clipboard
filename (for example, `image.png`) causes earlier image embeds with that name to display the latest
attachment. The original bytes can remain intact; the embed's filename resolves to a different row.

Observed in Q.Note, a fork of Lydie v2.0.0-alpha.8. The same relevant code was present in upstream
`main` at `383985a0`, checked on 2026-12-06. No matching public issue or merged fix was found during
that check. This report was prepared with AI assistance.

## Reproduction

1. Open a local folder workspace and edit a note.
2. Copy an image from a browser using **Copy image**, then paste it into the note.
3. Copy a different image that produces the same clipboard filename and paste again.
4. Observe that earlier embeds with the same target display the later image.

The trigger is repeated filenames; browser clipboard behavior may vary. A deterministic reproduction
uploads different byte arrays under `image.png` twice and resolves the resulting embed by filename.

## Expected

Each pasted image retains its own content, including after subsequent pastes and reopening the note.

## Actual and cause

- `plugins/slash-menu/src/index.tsx`: `addAndEmbed` forwards `file.name` unchanged, then inserts an
  embed whose target is `attachment.filename`.
- Attachment creation permits multiple records with the same filename.
- `packages/store/src/queries.ts`: attachments are listed newest first.
- `packages/plugin-api/src/attachments.ts`: `attachmentsByName` keeps the first record for a
  case-insensitive name. Every matching embed therefore switches to the newest upload.
- The file bridge allocates distinct physical paths, but those distinct paths do not become distinct
  attachment filenames used by the embeds.

In an isolated local-folder reproduction, both records were named `image.png`, while their physical
paths were `attachments/image.png` and `attachments/image 1.png`. Both original byte arrays remained
readable by their content hashes. This is reference ambiguity, not evidence that all original files
were overwritten. Existing affected notes should be inspected before attempting recovery.

## Proposed focused fix

Apply filename allocation in `uploadInto` / `addAndEmbed`, the shared paste, drop and slash-upload path:

1. Read names already used in the workspace, including trashed attachments so restoring one cannot
   introduce another collision.
2. Use the existing `uniqueFileName` helper from `@lydie/plugin-api/import`, already used for cover
   uploads. Allocate `image.png`, `image 2.png`, `image 3.png`, etc., case-insensitively.
3. Reserve names across all files in a batch.
4. Serialize overlapping upload batches for the same backend/workspace in a renderer, while keeping
   the original editor's document ID and mapping insertion positions through intervening edits.
5. Embed the filename returned by the successful upload.

This preserves the existing Markdown `![[filename]]` format, requires no schema migration, and avoids
changing attachment-create semantics for importers that precompute their link targets.

## Regression coverage

A real-browser test dispatches paste events carrying distinct PNG files with the same name. It checks
that overlapping later uploads receive unique names, the first image still displays its original
content, and all three images remain distinct after reload. The test must fail against the original
upload code and pass with the fix.

## Scope and follow-up

- This prevents new collisions through this renderer's shared page-upload path. It does not rename
  or repair existing ambiguous embeds automatically.
- This queue is per renderer/backend instance, not a global uniqueness guarantee across separate
  windows, devices, cover uploads or other writers. Authoritative atomic name allocation or stable
  attachment-ID embed references would be a broader follow-up, coordinated with the hosted core and
  Markdown/file compatibility.
- Do not automatically choose which historical image an existing ambiguous embed intended. Any
  recovery should preserve files and let the person verify the mapping.

## Local validation

- The new browser regression fails against the pre-fix bundle: all three attachments are named
  `image.png`.
- With the fix it passes: unique names and distinct rendered image dimensions survive reload.
- The first comparison used the already-installed Chromium build (Playwright revision 1223).
  The four paste/drop browser tests subsequently passed on the project-pinned Chromium revision 1255
  as well (using its full Chrome executable in headless mode).
- Slash-menu unit tests, slash-menu/web type-checks and package dependency boundaries passed.

The accompanying `lydie-pasted-images-fix.patch` is a historical snapshot of our original fix and its browser regression;
it excludes Q.Note branding and unrelated local changes.

## Desktop validation and installation status

An initial packaged smoke test indexed the files but did not report renderer readiness or a sidebar
row. The cause of that initial failure was not established. Subsequent fresh builds passed signature
verification and the packaged smoke test, including workspace readiness, sidebar rendering, indexing,
file watching and clean shutdown. The latest build also includes the Workspaces settings page, which
was checked in a separate running desktop instance with temporary folders and an isolated profile.
The installed app was left unchanged; passing later checks does not establish the initial failure's
cause. Browser regression results above specifically validate the shared upload path.
