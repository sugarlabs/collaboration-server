import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const nonStringNames = [
  ["missing", undefined],
  ["null", null],
  ["number", 123],
  ["object", { label: "Alice" }],
  ["array", ["Alice"]],
];

for (const [label, badName] of nonStringNames) {
  test(
    `non-string name (${label}) becomes empty string`,
    { timeout: 5000 },
    async (t) => {
      const server = await startServer();
      t.after(server.stop);
      const alice = await server.join("room", "Alice");
      const newcomer = await server.connect();

      const newName = once(alice, "add-new-name");
      const existingNames = once(newcomer, "add-existing-names");
      newcomer.emit("joinRoom", { room_id: "room", name: badName });

      assert.deepEqual((await newName)[0], { id: newcomer.id, name: "" });
      const [list] = await existingNames;
      assert.deepEqual(
        list.find((u) => u.id === newcomer.id),
        { id: newcomer.id, name: "" }
      );
    }
  );
}

test(
  "trims and caps long participant names at 64 characters",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const bob = await server.connect();

    const trimmed = once(alice, "add-new-name");
    bob.emit("joinRoom", { room_id: "room", name: "  Bob  " });
    assert.deepEqual((await trimmed)[0], { id: bob.id, name: "Bob" });

    const carol = await server.connect();
    const capped = once(alice, "add-new-name");
    carol.emit("joinRoom", { room_id: "room", name: "a".repeat(200) });
    assert.deepEqual((await capped)[0], {
      id: carol.id,
      name: "a".repeat(64),
    });
  }
);