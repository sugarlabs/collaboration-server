import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const invalidRoomIds = [
  ["missing", undefined],
  ["null", null],
  ["empty", ""],
  ["whitespace-only", "   "],
  ["number", 7],
  ["array", ["another-room"]],
  ["object", { id: "room" }],
];

for (const [description, room_id] of invalidRoomIds) {
  test(
    `joinRoom ignores an invalid room ID (${description}) and still accepts a valid join`,
    { timeout: 5000 },
    async (t) => {
      const server = await startServer();
      t.after(server.stop);
      const member = await server.join("valid-room", "Member");
      const sender = await server.connect();

      const cursors = [];
      const names = [];
      sender.on("add-existing-names", (users) => names.push(users));
      const validJoin = new Promise((resolve) => {
        sender.on("existing-cursor", (ids) => {
          cursors.push(ids);
          if (ids.some(({ id }) => id === member.id)) resolve();
        });
      });

      // The valid acknowledgement acts as a barrier for the earlier event.
      sender.emit("joinRoom", { room_id, name: "Sender" });
      sender.emit("joinRoom", { room_id: "valid-room", name: "Sender" });
      await validJoin;

      assert.deepEqual(cursors, [[{ id: member.id }, { id: sender.id }]]);
      assert.deepEqual(names, [
        [
          { id: member.id, name: "Member" },
          { id: sender.id, name: "Sender" },
        ],
      ]);
    }
  );
}

test(
  "repeating a join refreshes the sender without announcing another participant",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const names = [];
    const cursors = [];
    alice.on("add-new-name", (user) => names.push(user));
    alice.on("new-cursor", (cursor) => cursors.push(cursor));

    const bob = await server.join("room", "Bob");
    const existingNames = once(bob, "add-existing-names");
    const existingCursors = once(bob, "existing-cursor");
    bob.emit("joinRoom", { room_id: "room", name: "Bob" });
    const [users] = await existingNames;
    assert.deepEqual(users, [
      { id: alice.id, name: "Alice" },
      { id: bob.id, name: "Bob" },
    ]);
    const [ids] = await existingCursors;
    assert.deepEqual(ids, [{ id: alice.id }, { id: bob.id }]);

    // The next move arrives after any announcements from both joins.
    const moved = once(alice, "mouse-move");
    bob.emit("mouse-move", { room_id: "room", x: 1, y: 2 });
    await moved;
    assert.deepEqual(names, [{ id: bob.id, name: "Bob" }]);
    assert.deepEqual(cursors, [{ id: bob.id }]);

    const nextMove = once(alice, "mouse-move");
    bob.emit("joinRoom", { room_id: "room", name: "Robert" });
    bob.emit("mouse-move", { room_id: "room", x: 3, y: 4 });
    await nextMove;
    assert.deepEqual(names, [
      { id: bob.id, name: "Bob" },
      { id: bob.id, name: "Robert" },
    ]);
    assert.deepEqual(cursors, [{ id: bob.id }]);
  }
);
