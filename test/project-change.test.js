import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const start = async (t) => {
  const server = await startServer();
  t.after(server.stop);
  return server;
};

const change = (client, set, remove = [], room_id = "room") =>
  client.timeout(1000).emitWithAck("project-change", { room_id, set, remove });

// Join a room and return the project that the server sends.
const stateOnJoin = async (server, room_id = "room") => {
  const client = await server.connect();
  const state = once(client, "project-state");
  client.emit("joinRoom", { room_id, name: "Late" });
  return (await state)[0];
};

test("two users who change different blocks at once both keep their work", async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");
  const bob = await server.join("room", "Bob");
  const seenByAlice = once(alice, "project-change");
  const seenByBob = once(bob, "project-change");

  await Promise.all([change(alice, { a: "note" }), change(bob, { b: "tempo" })]);

  assert.deepEqual((await seenByAlice)[0], { set: { b: "tempo" }, remove: [] });
  assert.deepEqual((await seenByBob)[0], { set: { a: "note" }, remove: [] });
  assert.deepEqual((await stateOnJoin(server)).blocks, { a: "note", b: "tempo" });
});

test("users who change the same block at once end with the same block", async (t) => {
  const server = await start(t);
  const users = [await server.join("room", "Alice"), await server.join("room", "Bob")];
  const blocks = users.map(() => ({}));
  const rounds = 50;

  // As a client does: use changes of others when they arrive, its own when confirmed.
  users.forEach((user, i) =>
    user.on("project-change", ({ set }) => Object.assign(blocks[i], set))
  );
  await Promise.all(
    users.flatMap((user, i) =>
      Array.from({ length: rounds }, async (_, n) => {
        const set = { [`block${n % 5}`]: `user ${i}, change ${n}` };
        await new Promise((resolve) =>
          user.emit("project-change", { room_id: "room", set }, () => {
            Object.assign(blocks[i], set);
            resolve();
          })
        );
      })
    )
  );
  // A confirmation comes after every earlier change, so nothing is still on its way.
  await Promise.all(users.map((user) => change(user, {})));

  assert.deepEqual(blocks[0], blocks[1]);
  assert.deepEqual((await stateOnJoin(server)).blocks, blocks[0]);
});

test("removed blocks are gone for users who join later", async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");

  await change(alice, { a: 1, b: 2 });
  await change(alice, {}, ["a"]);

  assert.deepEqual(await stateOnJoin(server), { blocks: { b: 2 }, users: 2 });
});

test("the last user gets the project back after reloading the page", async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");

  await change(alice, { a: 1 });
  alice.disconnect();
  // Give the server time to notice that Alice has left.
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.deepEqual(await stateOnJoin(server), { blocks: { a: 1 }, users: 1 });
});

test("the project is kept when a user comes back in time", async (t) => {
  process.env.KEEP_PROJECT_MS = "300";
  t.after(() => delete process.env.KEEP_PROJECT_MS);
  const server = await start(t);
  const alice = await server.join("room", "Alice");
  await change(alice, { a: 1 });

  // Coming back in time stops the clock.
  alice.emit("exit-collaboration", { room_id: "room" });
  await once(alice, "exit-collaboration");
  await server.join("room", "Bob");
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.deepEqual((await stateOnJoin(server)).blocks, { a: 1 });
});

test("the project is forgotten when the room stays empty", async (t) => {
  process.env.KEEP_PROJECT_MS = "100";
  t.after(() => delete process.env.KEEP_PROJECT_MS);
  const server = await start(t);
  const alice = await server.join("room", "Alice");

  await change(alice, { a: 1 });
  alice.emit("exit-collaboration", { room_id: "room" });
  await once(alice, "exit-collaboration");
  await new Promise((resolve) => setTimeout(resolve, 500));

  assert.deepEqual(await stateOnJoin(server), { blocks: {}, users: 1 });
});

test("only users in the room can change its project", async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");
  const stranger = await server.join("other-room", "Stranger");

  await change(alice, { a: 1 });
  await assert.rejects(change(stranger, { a: "changed" }, ["a"]));

  assert.deepEqual((await stateOnJoin(server)).blocks, { a: 1 });
});

test("malformed changes are ignored", async (t) => {
  const server = await start(t);
  const alice = await server.join("room", "Alice");

  await change(alice, { a: 1 });
  const bad = [{ set: ["x"] }, { set: null }, { set: "x" }, { remove: "a" }, { remove: null }, { set: 5 }];
  bad.forEach((data) => alice.emit("project-change", { room_id: "room", ...data }));
  alice.emit("project-change", { room_id: "room", set: { b: 2 } }, "not a function");
  await change(alice, { c: 3 });

  assert.deepEqual((await stateOnJoin(server)).blocks, { a: 1, b: 2, c: 3 });
});
