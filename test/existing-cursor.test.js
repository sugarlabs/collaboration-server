import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

test(
  "a new user gets the socket ids that later cursor events use",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");
    await server.join("other-room", "Dave");

    const carol = await server.connect();
    const existing = once(carol, "existing-cursor");
    const announced = once(alice, "new-cursor");
    carol.emit("joinRoom", { room_id: "room", name: "Carol" });

    const [cursors] = await existing;
    const others = cursors.filter(({ id }) => id !== carol.id);
    assert.deepEqual(others, [{ id: alice.id }, { id: bob.id }]);
    assert.deepEqual(await announced, [{ id: carol.id }]);

    const moved = once(carol, "mouse-move");
    alice.emit("mouse-move", { room_id: "room", x: 1, y: 2 });
    const [{ socket_id }] = await moved;
    assert.equal(socket_id, others[0].id);

    const removed = once(carol, "remove-cursor");
    bob.disconnect();
    assert.deepEqual(await removed, [others[1].id]);
  }
);
