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

for (const [description, payload] of Object.entries(PAYLOADS)) {
  test(
    `a buffered exit with ${description} is acknowledged on reconnect`,
    { timeout: 5000 },
    async (t) => {
      const server = await startServer();
      t.after(server.stop);
      const client = await server.join("room", "Alice");
      const previousId = client.id;
      client.disconnect();
      const responses = [];
      client.on("exit-collaboration", (users) => responses.push(users));

      // Socket.IO flushes an exit buffered while disconnected before the
      // client's connect handler sends joinRoom.
      client.emit("exit-collaboration", payload);
      client.once("connect", () =>
        client.emit("joinRoom", { room_id: "room", name: "Alice" })
      );
      const joined = once(client, "existing-cursor");
      client.connect();
      await joined;

      assert.notEqual(client.id, previousId);

      assert.deepEqual(responses, [[]]);
    }
  );
}

test(
  "retrying an exit after the last user left is still acknowledged",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");

    const firstExit = once(alice, "exit-collaboration");
    alice.emit("exit-collaboration", { room_id: "room" });
    assert.deepEqual(await firstExit, [[alice.id]]);

    const responses = [];
    alice.on("exit-collaboration", (users) => responses.push(users));
    alice.emit("exit-collaboration", { room_id: "room" });
    // Wait for a later response instead of sleeping to detect the missing ack.
    alice.emit("joinRoom", { room_id: "room", name: "Alice" });
    await once(alice, "existing-cursor");

    assert.deepEqual(responses, [[]]);
  }
);

test(
  "retrying an exit does not disturb participants still in the room",
  { timeout: 5000 },
  async (t) => {
    const server = await startServer();
    t.after(server.stop);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");
    const removed = [];
    alice.on("remove-cursor", (id) => removed.push(id));

    const firstExit = once(bob, "exit-collaboration");
    const firstRemoval = once(alice, "remove-cursor");
    bob.emit("exit-collaboration", { room_id: "room" });
    assert.deepEqual(await firstExit, [[alice.id, bob.id]]);
    await firstRemoval;

    const retry = once(bob, "exit-collaboration");
    bob.emit("exit-collaboration", { room_id: "room" });
    assert.deepEqual(await retry, [[]]);

    alice.emit("joinRoom", { room_id: "room", name: "Alice" });
    const [cursors] = await once(alice, "existing-cursor");
    assert.deepEqual(cursors, [{ id: alice.id }]);
    assert.deepEqual(removed, [bob.id]);
  }
);
