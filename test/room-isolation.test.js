import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const projectEvents = [
  "new-block-added",
  "new-block-deleted",
  "block-moved/connected/disconnected",
  "block-value-updated",
];

test("a collaboration room is isolated from a socket's private room", { timeout: 5000 }, async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const observer = await server.join("other-room", "Observer");
  const room_id = observer.id;
  const received = [];
  for (const event of ["add-new-name", "new-cursor", "mouse-move", "remove-cursor", ...projectEvents]) {
    observer.on(event, () => received.push(event));
  }

  const alice = await server.join(room_id, "Alice");
  const bob = await server.join(room_id, "Bob");
  const expected = JSON.stringify([[0, "start", 10, 20, [null, null, null]]]);
  const moved = once(bob, "mouse-move");
  alice.emit("mouse-move", { room_id, x: 42, y: 24 });
  const [position] = await moved;
  assert.equal(position.socket_id, alice.id);
  assert.equal(position.x, 42);
  for (const event of projectEvents) {
    const update = once(bob, event);
    alice.emit(event, { room_id, update: expected });
    assert.deepEqual(await update, [expected]);
  }
  const removed = once(bob, "remove-cursor");
  const exited = once(alice, "exit-collaboration");
  alice.emit("exit-collaboration", { room_id });
  await exited;
  assert.deepEqual(await removed, [alice.id]);

  // An acknowledgement on the observer's own socket comes after any earlier
  // broadcasts addressed to it. No timing-based sleep is needed.
  const acknowledged = once(observer, "existing-cursor");
  observer.emit("joinRoom", { room_id: "other-room", name: "Observer" });
  assert.deepEqual(await acknowledged, [[{ id: observer.id }]]);
  assert.deepEqual(received, []);
});

test("room-bound events reject non-string targets rather than broadcasting across rooms", { timeout: 5000 }, async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const alice = await server.join("first", "Alice");
  const bob = await server.join("first", "Bob");
  const carol = await server.join("second", "Carol");
  const collected = [[], []];
  for (const [i, client] of [bob, carol].entries()) {
    for (const event of ["mouse-move", ...projectEvents]) {
      client.on(event, (payload) => collected[i].push([event, payload]));
    }
  }
  // All supported clients use a single string room ID, not an array of targets.
  // Send a valid event afterwards and use acknowledgements as receive barriers.
  for (const room_id of [["first", "second"], ["first"], null, undefined, 23]) {
    for (const event of ["mouse-move", ...projectEvents]) {
      alice.emit(event, { room_id, x: 5, y: 6, update: "ignored" });
    }
  }
  const valid = once(bob, "new-block-added");
  alice.emit("new-block-added", { room_id: "first", update: "valid" });
  assert.deepEqual(await valid, ["valid"]);
  const received = once(carol, "existing-cursor");
  carol.emit("joinRoom", { room_id: "second", name: "Carol" });
  await received;
  assert.deepEqual(collected, [[["new-block-added", "valid"]], []]);
});
