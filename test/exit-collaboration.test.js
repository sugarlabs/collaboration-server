import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

// Music Blocks sends the room id in an object from the toolbar, but on its own
// from the Planet page.
const PAYLOADS = {
  "an object": { room_id: "room" },
  "a plain room id": "room",
};

for (const [description, payload] of Object.entries(PAYLOADS)) {
  test(
    `a user who exits with ${description} leaves the room`,
    { timeout: 5000 },
    async (t) => {
      const server = await startServer();
      t.after(server.stop);
      const alice = await server.join("room", "Alice");
      const bob = await server.join("room", "Bob");
      const bobId = bob.id;

      const received = [];
      bob.on("new-block-added", (update) => received.push(update));

      const exited = once(bob, "exit-collaboration");
      const cursorRemoved = once(alice, "remove-cursor");
      bob.emit("exit-collaboration", payload);

      assert.deepEqual(await exited, [[alice.id, bobId]]);
      assert.deepEqual(await cursorRemoved, [bobId]);

      // Alice's change must not reach Bob, who is still connected.
      alice.emit("new-block-added", { room_id: "room", update: "project" });
      // The server answers these only after it has handled the change above.
      alice.emit("joinRoom", { room_id: "other-room", name: "Alice" });
      await once(alice, "existing-cursor");
      bob.emit("joinRoom", { room_id: "other-room", name: "Bob" });
      await once(bob, "existing-cursor");
      assert.deepEqual(received, []);
    }
  );
}
