import { test } from "node:test";
import assert from "node:assert/strict";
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
