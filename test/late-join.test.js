import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const PROJECT_EVENTS = [
  "new-block-added",
  "new-block-deleted",
  "block-moved/connected/disconnected",
  "block-value-updated",
];

const start = async (t) => {
  const server = await startServer();
  t.after(server.stop);
  return server;
};

// Join a room and return the projects received before the server's next reply.
const projectsOnJoin = async (server, room_id) => {
  const client = await server.connect();
  const received = [];
  PROJECT_EVENTS.forEach((event) =>
    client.on(event, (update) => received.push(update))
  );
  client.emit("joinRoom", { room_id, name: "Late" });
  client.emit("exit-collaboration", { room_id });
  await once(client, "exit-collaboration");
  return received;
};

for (const event of PROJECT_EVENTS) {
  test(`a late joiner gets the project from "${event}"`, { timeout: 5000 }, async (t) => {
    const server = await start(t);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");

    // Listen all the time, because both changes can arrive together
    const latest = new Promise((resolve) =>
      bob.on(event, (update) => update === "latest project" && resolve())
    );
    alice.emit("new-block-added", { room_id: "room", update: "old project" });
    alice.emit(event, { room_id: "room", update: "latest project" });
    await latest;

    assert.deepEqual(await projectsOnJoin(server, "room"), ["latest project"]);
  });
}

test("a user who joins before any change gets no project", { timeout: 5000 }, async (t) => {
  const server = await start(t);
  await server.join("room", "Alice");

  assert.deepEqual(await projectsOnJoin(server, "room"), []);
});

test("a project is not sent to other rooms", { timeout: 5000 }, async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");
  const bob = await server.join("room", "Bob");

  alice.emit("new-block-added", { room_id: "room", update: "project" });
  await once(bob, "new-block-added");

  assert.deepEqual(await projectsOnJoin(server, "other-room"), []);
});

test("a project is removed when the last user leaves", { timeout: 5000 }, async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");
  const bob = await server.join("room", "Bob");

  alice.emit("new-block-added", { room_id: "room", update: "project" });
  await once(bob, "new-block-added");
  const aliceLeft = once(bob, "remove-cursor");
  alice.disconnect();
  await aliceLeft;
  bob.disconnect();
  // Give the server time to notice that Bob has left.
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(await projectsOnJoin(server, "room"), []);
});

for (const event of PROJECT_EVENTS) {
  test(`"${event}" from outside a room changes nothing in it`, { timeout: 5000 }, async (t) => {
    const server = await start(t);
    const alice = await server.join("room", "Alice");
    const bob = await server.join("room", "Bob");
    const stranger = await server.join("other-room", "Stranger");
    const seenByBob = [];
    PROJECT_EVENTS.forEach((name) => bob.on(name, (update) => seenByBob.push(update)));

    alice.emit("new-block-added", { room_id: "room", update: "project" });
    await once(bob, "new-block-added");
    stranger.emit(event, { room_id: "room", update: "stranger" });
    // The server handles this after the project event, so Bob has received both by then.
    stranger.emit("mouse-move", { room_id: "room", x: 1, y: 1 });
    await once(bob, "mouse-move");

    assert.deepEqual(seenByBob, ["project"]);
    assert.deepEqual(await projectsOnJoin(server, "room"), ["project"]);
  });
}
