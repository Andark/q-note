// A plain launch reopens the folder the app was last on, and falls back to the start screen (with
// the folder still listed) once that folder is gone. Loads apps/web/.e2e/desktop (LYDIE_WEB_DIST),
// built by the desktop `test:e2e` script.
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { LocalBackend } from "@lydie/app/backend";
import type { Platform, WorkspaceScope } from "@lydie/platform";
import { _electron as electron } from "playwright-core";
import type { ElectronApplication, Page } from "playwright-core";

import { launchEnv } from "./env.ts";
import { poll } from "./poll.ts";

const electronBinary = createRequire(import.meta.url)("electron") as string;
const mainScript = resolve(import.meta.dirname, "../out/main/index.js");
const webDist = resolve(import.meta.dirname, "../../web/.e2e/desktop");

type TestWindow = {
  __lydie: {
    host: {
      app: {
        backend: Pick<LocalBackend, "ops">;
        workspace: { workspaceId: string };
        openDoc: (id: string) => void;
      };
    };
  };
};

let base: string;
let folder: string;
let env: Record<string, string>;
let app: ElectronApplication | null = null;

async function launch(args: string[] = []): Promise<Page> {
  app = await electron.launch({ executablePath: electronBinary, args: [mainScript, ...args], env });
  return app.firstWindow();
}

async function quit() {
  await app?.close();
  app = null;
}

const scopeOf = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { lydiePlatform: Platform }).lydiePlatform.scope,
  ) as Promise<WorkspaceScope>;

describe.skipIf(!existsSync(join(webDist, "index.html")))("reopening the last workspace", () => {
  beforeAll(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "lydie-e2e-restore-")));
    folder = join(base, "vault");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "Note.md"), "Hello.\n");
    env = launchEnv({ LYDIE_USER_DATA: join(base, "user-data"), LYDIE_WEB_DIST: webDist });
  });

  afterAll(async () => {
    await quit();
    await rm(base, { recursive: true, force: true });
  });

  it("reopens the folder after a launch without arguments", async () => {
    const first = await launch([`--open-folder=${folder}`]);
    await first.getByTestId("app-shell").waitFor({ timeout: 30_000 });
    const state = join(base, "user-data", "state.json");
    const saved = await poll(
      () => readFile(state, "utf8").catch(() => ""),
      (text) => text.includes('"lastWorkspace"'),
    );
    expect(JSON.parse(saved).lastWorkspace).toEqual({ kind: "folder", id: folder });
    await quit();

    const second = await launch();
    await second.getByTestId("app-shell").waitFor({ timeout: 30_000 });
    expect(await scopeOf(second)).toMatchObject({ kind: "local", folder: { id: folder } });
    await quit();
  });

  it("shows the start screen when the folder is gone, and says so when it is picked", async () => {
    await rm(folder, { recursive: true, force: true });
    const page = await launch();
    await page.getByTestId("desktop-start").waitFor({ timeout: 30_000 });
    expect((await scopeOf(page)).kind).toBe("none");
    const recent = page.getByTestId("recent-workspaces");
    await recent.getByRole("button", { name: /^vault/ }).click();
    await page.getByRole("alert").filter({ hasText: "moved or deleted" }).waitFor();

    await recent.getByRole("button", { name: "Remove vault from the list" }).click();
    await recent.waitFor({ state: "detached" });
    await quit();
  });

  it("creates a SQLite workspace from the picker and restores it after quitting", async () => {
    const page = await launch(["--new-window"]);
    await page.getByRole("button", { name: "New SQLite workspace…" }).click();
    const dialog = page.getByRole("dialog", { name: "New SQLite workspace" });
    await dialog.getByRole("textbox", { name: "Workspace name" }).fill("Photo journal");
    const opened = app!.waitForEvent("window");
    await dialog.getByRole("button", { name: "Create workspace" }).click();
    const workspace = await opened;
    await workspace.getByTestId("app-shell").waitFor();
    const scope = await scopeOf(workspace);
    expect(scope).toMatchObject({ kind: "database", workspace: { name: "Photo journal" } });
    await quit();

    const restored = await launch();
    await restored.getByTestId("app-shell").waitFor();
    expect(await scopeOf(restored)).toEqual(scope);
    await quit();

    const picker = await launch(["--new-window"]);
    const reopened = app!.waitForEvent("window");
    await picker
      .getByTestId("recent-workspaces")
      .getByRole("button", { name: /^Photo journal/ })
      .click();
    const reopenedPage = await reopened;
    await reopenedPage.getByTestId("app-shell").waitFor();
    expect(await scopeOf(reopenedPage)).toEqual(scope);
    await quit();

    const markdown = join(base, "Markdown journal");
    await mkdir(markdown);
    await writeFile(join(markdown, "Note.md"), "Hello.\n");
    const folderPage = await launch([`--open-folder=${markdown}`]);
    await folderPage.getByRole("button", { name: "Workspace: Markdown journal" }).click();
    const menu = folderPage.getByTestId("workspace-list");
    await menu.getByTestId("workspace-folder").filter({ hasText: "Markdown journal" }).waitFor();
    const switched = app!.waitForEvent("window");
    await menu.getByTestId("workspace-database").filter({ hasText: "Photo journal" }).click();
    const switchedPage = await switched;
    await switchedPage.getByTestId("app-shell").waitFor();
    expect(await scopeOf(switchedPage)).toEqual(scope);
    await quit();
  }, 60_000);

  it("reviews an article’s English Words after reopening the desktop app", async () => {
    const sourceEnv = env;
    env = { ...env, LYDIE_USER_DATA: join(base, "words-profile") };
    try {
      const picker = await launch(["--new-window"]);
      await picker.getByRole("button", { name: "New SQLite workspace…" }).click();
      const create = picker.getByRole("dialog", { name: "New SQLite workspace" });
      await create.getByRole("textbox", { name: "Workspace name" }).fill("Reading");
      const opened = app!.waitForEvent("window");
      await create.getByRole("button", { name: "Create workspace" }).click();
      const first = await opened;
      await first.getByTestId("app-shell").waitFor();
      const articleId = await first.evaluate(async () => {
        const { app } = (window as unknown as TestWindow).__lydie.host;
        const note = await app.backend.ops.doc.create({
          workspaceId: app.workspace.workspaceId,
          title: "An article",
          markdown: "Water looks plentiful. We often take clean water for granted. It matters.",
        });
        app.openDoc(note.id);
        return note.id;
      });
      const paragraph = first.locator(".tiptap").getByText(/^Water looks plentiful/);
      await paragraph.click();
      await paragraph.evaluate((element) => {
        const node = element.firstChild!;
        const phrase = "take clean water for granted";
        const start = node.textContent!.indexOf(phrase);
        if (start < 0) throw new Error("The selected passage is missing");
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, start + phrase.length);
        const selection = window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
      });
      await first.getByRole("button", { name: "Save word or phrase", exact: true }).click();
      const save = first.getByRole("dialog", { name: "Save word or phrase" });
      await save.getByText("We often take clean water for granted.", { exact: true }).waitFor();
      await save
        .getByRole("textbox", { name: "Word or phrase", exact: true })
        .fill("take for granted");
      const phonetic = "/teɪk fər ˈɡræntɪd/";
      await save.getByRole("textbox", { name: /Phonetic notation/ }).fill(phonetic);
      await save.getByRole("textbox", { name: /Meaning or translation/ }).fill("认为……理所当然");
      await save.getByRole("button", { name: "Save", exact: true }).click();
      await save.waitFor({ state: "detached" });
      await first
        .getByRole("button", { name: "take clean water for granted", exact: true })
        .waitFor();
      await quit();

      const reopened = await launch();
      await reopened.getByTestId("app-shell").waitFor();
      await reopened.evaluate(
        (id) => (window as unknown as TestWindow).__lydie.host.app.openDoc(id),
        articleId,
      );
      await reopened.getByRole("button", { name: "English Words", exact: true }).click();
      const review = reopened.getByRole("tabpanel", { name: "English Words", exact: true });
      await review.getByRole("heading", { name: "take for granted" }).waitFor();
      await review.getByText(phonetic, { exact: true }).waitFor();
      await review.getByText("认为……理所当然", { exact: true }).waitFor();
      const passage = reopened.getByRole("button", {
        name: "take clean water for granted",
        exact: true,
      });
      await passage.click();
      const preview = reopened.getByRole("dialog", { name: "take for granted", exact: true });
      await preview.getByText(phonetic, { exact: true }).waitFor();
      await preview.getByText("认为……理所当然", { exact: true }).waitFor();
      expect(await passage.evaluate((span) => getComputedStyle(span).textDecorationStyle)).toBe(
        "dashed",
      );
      await reopened.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });
      await passage.press("Enter");
      await preview.waitFor();
      await reopened.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });
      await review.getByRole("button", { name: "Jump to passage" }).click();
      expect(
        await poll(
          () => reopened.evaluate(() => window.getSelection()?.toString()),
          (selection) => selection === "take clean water for granted",
        ),
      ).toBe("take clean water for granted");
    } finally {
      await quit();
      env = sourceEnv;
    }
  }, 60_000);

  it("backs up and restores a SQLite workspace through Settings", async () => {
    const backups = join(base, "backups");
    await mkdir(backups);
    const openSettings = async (page: Page) => {
      await page.evaluate(() => (window as any).__lydie.host.app.runCommand("core.openSettings"));
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Import and export", exact: true }).click();
      return settings;
    };
    const selectDirectory = (directory: string) =>
      app!.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      }, directory);

    const sourceEnv = env;
    try {
      env = { ...env, LYDIE_USER_DATA: join(base, "backup-source") };
      const picker = await launch(["--new-window"]);
      await picker.getByRole("button", { name: "New SQLite workspace…" }).click();
      const create = picker.getByRole("dialog", { name: "New SQLite workspace" });
      await create.getByRole("textbox", { name: "Workspace name" }).fill("Backup journal");
      const created = app!.waitForEvent("window");
      await create.getByRole("button", { name: "Create workspace" }).click();
      const source = await created;
      await source.getByTestId("app-shell").waitFor();
      const scope = await scopeOf(source);
      await selectDirectory(backups);
      await (
        await openSettings(source)
      )
        .getByRole("button", { name: "Back up", exact: true })
        .click();
      const snapshots = await poll(
        () => readdir(backups),
        (files) => files.some((file) => file.startsWith("Q.Note backup ")),
      );
      const snapshot = snapshots.find((file) => file.startsWith("Q.Note backup "));
      expect(snapshot).toBeDefined();
      await quit();

      env = { ...sourceEnv, LYDIE_USER_DATA: join(base, "backup-target") };
      const markdown = join(base, "Restore test folder");
      await mkdir(markdown);
      const target = await launch([`--open-folder=${markdown}`]);
      await target.getByTestId("app-shell").waitFor();
      await selectDirectory(join(backups, snapshot!));
      const opened = app!.waitForEvent("window");
      await (
        await openSettings(target)
      )
        .getByRole("button", { name: "Restore", exact: true })
        .click();
      const restored = await opened;
      await restored.getByTestId("app-shell").waitFor();
      expect(await scopeOf(restored)).toEqual(scope);
    } finally {
      await quit();
      env = sourceEnv;
    }
  }, 60_000);

  it("switches to another recent folder from the workspace menu, in place", async () => {
    const [one, two] = [join(base, "One"), join(base, "Two")];
    for (const dir of [one, two]) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "Note.md"), "Hi.\n");
    }
    await (await launch([`--open-folder=${one}`])).getByTestId("app-shell").waitFor({
      timeout: 30_000,
    });
    await quit();

    const page = await launch([`--open-folder=${two}`]);
    await page.getByTestId("app-shell").waitFor({ timeout: 30_000 });
    await page.getByRole("button", { name: "Workspace: Two" }).click();
    const list = page.getByTestId("workspace-list");
    await expect(
      list.getByRole("button", { name: /^Two/ }).getAttribute("aria-current"),
    ).resolves.toBe("true");
    await list.getByTestId("open-folder").waitFor();

    const opened = app!.waitForEvent("window");
    await list.getByRole("button", { name: /^One/ }).click();
    const next = await opened;
    await next.getByTestId("app-shell").waitFor({ timeout: 30_000 });
    expect(await scopeOf(next)).toMatchObject({ kind: "local", folder: { id: one } });
    expect(
      await poll(
        async () => app!.windows().length,
        (n) => n === 1,
      ),
    ).toBe(1);
    await quit();
  });
});
