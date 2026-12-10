import { afterEach, expect, test } from "bun:test";

import { HostProvider } from "@lydie/plugin-api";
import type { AppApi, HostBridge } from "@lydie/plugin-api";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { WorkspacesPage } from "./Workspaces.tsx";

afterEach(cleanup);
function show(api: NonNullable<AppApi["workspaceFolders"]>) {
  return render(
    <HostProvider host={{ app: { workspaceFolders: api } } as unknown as HostBridge}>
      <WorkspacesPage />
    </HostProvider>,
  );
}
test("shows paths and statuses, protects current workspace, and removes only the selected history entry", async () => {
  const forgotten: string[] = [];
  show({
    currentId: "/notes",
    databaseWorkspaces: {
      currentId: null,
      list: async () => [{ id: "journal", name: "Photo journal" }],
    },
    list: async () => [
      {
        id: "/notes",
        name: "QNote",
        path: "/Users/me/Documents/QNote",
        openedAt: 2,
        status: "available",
      },
      {
        id: "/old",
        name: "QNotes",
        path: "/Users/me/Documents/QNotes",
        openedAt: 1,
        status: "missing",
      },
    ],
    forget: async (id) => {
      forgotten.push(id);
    },
  });
  await screen.findByText("/Users/me/Documents/QNotes");
  expect(screen.getByText("Photo journal")).toBeTruthy();
  expect(screen.getByText("SQLite workspace")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Remove Photo journal from the list" })).toBeNull();
  expect(screen.getByText("Current · Available")).toBeTruthy();
  expect(screen.getByText("Missing")).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: "Remove QNote from the list" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Remove QNotes from the list" }));
  await waitFor(() => expect(screen.queryByText("/Users/me/Documents/QNotes")).toBeNull());
  expect(forgotten).toEqual(["/old"]);
  expect(screen.getByText("/Users/me/Documents/QNote")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Files were kept");
});

test("retains entries on failed removal and refreshes availability", async () => {
  let available = false;
  show({
    currentId: null,
    list: async () => [
      { id: "/old", name: "QNotes", openedAt: 1, status: available ? "available" : "unavailable" },
    ],
    forget: async () => {
      throw new Error("disk error");
    },
  });
  await screen.findByText("Unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Remove QNotes from the list" }));
  await screen.findByRole("alert");
  expect(screen.getByText("QNotes")).toBeTruthy();
  available = true;
  fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));
  await screen.findByText("Available");
  expect(screen.queryByRole("alert")).toBeNull();
});
