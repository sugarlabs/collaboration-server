import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const barrier = async (client, label) => {
  client.emit("joinRoom", {
    room_id: `${client.id}-${label}`,
    name: "Barrier",
  });
  await once(client, "existing-cursor");
};

const collectUntilSender = (client, targetId) => {
  const moves = [];
  const done = new Promise((resolve) => {
    client.on("mouse-move", (move) => {
      moves.push(move);
      if (move.socket_id === targetId) resolve(moves);
    });
  });
  return done;
};

test(
  "ignores mouse-move from a socket that has not joined the room",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");
    const outsider = await server.connect();

    const received = collectUntilSender(bob, alice.id);
    outsider.emit("mouse-move", { room_id: "room", x: 1, y: 2 });
    await barrier(outsider, "barrier");
    alice.emit("mouse-move", { room_id: "room", x: 10, y: 20 });

    assert.deepEqual(await received, [{ socket_id: alice.id, x: 10, y: 20 }]);
  }
);

test(
  "ignores mouse-move from a socket that already left the room",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");
    const carol = await server.join("room", "Carol");

    carol.emit("exit-collaboration", "room");
    await once(carol, "exit-collaboration");

    const received = collectUntilSender(bob, alice.id);
    carol.emit("mouse-move", { room_id: "room", x: 5, y: 6 });
    await barrier(carol, "barrier");
    alice.emit("mouse-move", { room_id: "room", x: 30, y: 40 });

    assert.deepEqual(await received, [{ socket_id: alice.id, x: 30, y: 40 }]);
  }
);