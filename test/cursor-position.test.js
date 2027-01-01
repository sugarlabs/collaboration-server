import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const position = { x: 0, y: 42, scrollx: -10, scrolly: 20 };

const join = async (client, room_id, name = "Bob") => {
  client.emit("joinRoom", { room_id, name });
  await once(client, "existing-cursor");
};

const onJoin = async (server, room) => {
  const client = await server.connect();
  const events = [];
  client.on("existing-cursor", () => events.push("cursors"));
  client.on("mouse-move", (move) => events.push(move));
  await join(client, room);
  // Wait for an ordered reply after the replay without using a timer.
  await join(client, client.id + "-barrier");
  return events.slice(0, -1);
};

test(
  "a late joiner gets the last position after the cursor ids",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const observer = await server.join("room", "Observer");
    const moves = [];
    observer.on("mouse-move", (move) => moves.push(move));

    alice.emit("mouse-move", { room_id: "room", x: 1, y: 2 });
    alice.emit("mouse-move", { room_id: "room", ...position });
    await join(alice, "other");
    alice.emit("mouse-move", { room_id: "other", x: 3, y: 4 });
    await join(alice, "barrier");

    const last = { socket_id: alice.id, ...position };
    assert.deepEqual(await onJoin(server, "room"), ["cursors", last]);
    assert.deepEqual(await onJoin(server, "other"), [
      "cursors",
      { socket_id: alice.id, x: 3, y: 4 },
    ]);
    await join(observer, "done");
    assert.deepEqual(moves, [{ socket_id: alice.id, x: 1, y: 2 }, last]);
  }
);

test(
  "leaving and rejoining does not restore an old position",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    await server.join("room", "Observer");
    alice.emit("mouse-move", { room_id: "room", ...position });
    alice.emit("exit-collaboration", "room");
    await once(alice, "exit-collaboration");
    await join(alice, "room", "Alice");
    alice.emit("mouse-move", { room_id: "room", x: null, y: 3 });
    await join(alice, "done");
    assert.deepEqual(await onJoin(server, "room"), ["cursors"]);
  }
);

test(
  "a disconnect removes only that participant's position",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const carol = await server.join("room", "Carol");
    const first = { socket_id: alice.id, ...position };
    const second = { socket_id: carol.id, x: 4, y: 5 };

    alice.emit("mouse-move", { room_id: "room", ...position });
    await once(carol, "mouse-move");
    carol.emit("mouse-move", { room_id: "room", x: 4, y: 5 });
    await once(alice, "mouse-move");
    assert.deepEqual(await onJoin(server, "room"), ["cursors", first, second]);

    carol.disconnect();
    await once(alice, "remove-cursor");
    assert.deepEqual(await onJoin(server, "room"), ["cursors", first]);
  }
);
