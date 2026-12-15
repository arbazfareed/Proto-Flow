import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createEmptyProject } from "../project/schema";
import { readSharedProject, syncSharedProject } from "./provider";

describe("collaboration project synchronization", () => {
  it("synchronizes top-level project edits between documents", () => {
    const project = createEmptyProject("Shared prototype");
    const host = new Y.Doc();
    const guest = new Y.Doc();
    syncSharedProject(host, project);
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));

    const updated = readSharedProject(host);
    updated.name = "Updated prototype";
    syncSharedProject(host, updated);
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));

    expect(readSharedProject(guest).name).toBe("Updated prototype");
    host.destroy();
    guest.destroy();
  });

  it("merges concurrent edits to separate variable records", () => {
    const project = createEmptyProject("Shared prototype");
    project.variables = [
      {
        id: crypto.randomUUID(),
        name: "headline",
        type: "string",
        initial: "Start",
        scope: "project",
      },
      {
        id: crypto.randomUUID(),
        name: "counter",
        type: "number",
        initial: 0,
        scope: "project",
      },
    ];

    const host = new Y.Doc();
    const guest = new Y.Doc();
    syncSharedProject(host, project);
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));

    const hostEdit = readSharedProject(host);
    hostEdit.variables[0].initial = "Updated by host";
    syncSharedProject(host, hostEdit);

    const guestEdit = readSharedProject(guest);
    guestEdit.variables[1].initial = 42;
    syncSharedProject(guest, guestEdit);

    const hostUpdate = Y.encodeStateAsUpdate(host);
    const guestUpdate = Y.encodeStateAsUpdate(guest);
    Y.applyUpdate(host, guestUpdate);
    Y.applyUpdate(guest, hostUpdate);

    expect(readSharedProject(host).variables.map((variable) => variable.initial)).toEqual([
      "Updated by host",
      42,
    ]);
    expect(readSharedProject(guest).variables.map((variable) => variable.initial)).toEqual([
      "Updated by host",
      42,
    ]);
    host.destroy();
    guest.destroy();
  });

  it("adds a variable without reinserting already-integrated Yjs records", () => {
    const project = createEmptyProject("Shared prototype");
    project.variables = [{
      id: crypto.randomUUID(),
      name: "headline",
      type: "string",
      initial: "Start",
      scope: "project",
    }];

    const host = new Y.Doc();
    const guest = new Y.Doc();
    syncSharedProject(host, project);
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));

    const updated = readSharedProject(host);
    updated.variables.push({
      id: crypto.randomUUID(),
      name: "counter",
      type: "number",
      initial: 0,
      scope: "project",
    });

    expect(() => syncSharedProject(host, updated)).not.toThrow();
    const guestEdit = readSharedProject(guest);
    guestEdit.variables[0].initial = "Updated by guest";
    syncSharedProject(guest, guestEdit);

    const hostUpdate = Y.encodeStateAsUpdate(host);
    const guestUpdate = Y.encodeStateAsUpdate(guest);
    Y.applyUpdate(host, guestUpdate);
    Y.applyUpdate(guest, hostUpdate);
    expect(readSharedProject(guest).variables.map((variable) => variable.name))
      .toEqual(["headline", "counter"]);
    expect(readSharedProject(host).variables[0]?.initial).toBe("Updated by guest");
    expect(readSharedProject(guest).variables[0]?.initial).toBe("Updated by guest");

    const removed = readSharedProject(host);
    removed.variables.pop();
    syncSharedProject(host, removed);
    Y.applyUpdate(guest, Y.encodeStateAsUpdate(host));
    expect(readSharedProject(guest).variables.map((variable) => variable.name))
      .toEqual(["headline"]);
    host.destroy();
    guest.destroy();
  });

  it("reorders ID-backed records without reusing integrated Yjs items", () => {
    const project = createEmptyProject("Shared prototype");
    project.variables = [
      { id: crypto.randomUUID(), name: "first", type: "string", initial: "", scope: "project" },
      { id: crypto.randomUUID(), name: "second", type: "string", initial: "", scope: "project" },
    ];
    const doc = new Y.Doc();
    syncSharedProject(doc, project);

    const reordered = readSharedProject(doc);
    reordered.variables.reverse();
    expect(() => syncSharedProject(doc, reordered)).not.toThrow();
    expect(readSharedProject(doc).variables.map((variable) => variable.name))
      .toEqual(["second", "first"]);
    doc.destroy();
  });
});
