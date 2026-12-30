import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const EVENTS = [
  "joinRoom",
  "mouse-move",
  "new-block-added",
  "new-block-deleted",
  "block-moved/connected/disconnected",
  "block-value-updated",
  "exit-collaboration",
];

for (const event of EVENTS) {
  test(
    `a malformed "${event}" event does not stop the server`,
    { timeout: 5000 },
    async (t) => {
      const server = await startServer();
      t.after(server.stop);
      const alice = await server.join("room", "Alice");
      const bob = await server.join("room", "Bob");
      const sender = await server.connect();

      sender.emit(event);
      sender.emit(event, null);
      sender.emit(event, "not an object");
      // The server answers this only after it has handled the events above.
      sender.emit("joinRoom", { room_id: "other-room", name: "Sender" });
      await once(sender, "existing-cursor");

      const received = once(bob, "new-block-added");
      alice.emit("new-block-added", { room_id: "room", update: "project" });
      assert.deepEqual(await received, ["project"]);
    }
  );
}
