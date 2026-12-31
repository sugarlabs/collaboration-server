import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "./helpers.js";

const start = async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const alice = await server.join("room", "Alice");
  const bob = await server.join("room", "Bob");
  return { alice, bob };
};

test("a project over 1 MB reaches the others", { timeout: 5000 }, async (t) => {
  const { alice, bob } = await start(t);
  const update = "x".repeat(2_000_000);

  const received = once(bob, "new-block-added");
  alice.emit("new-block-added", { room_id: "room", update });

  const [project] = await received;
  assert.equal(project.length, update.length);
});

test("MAX_MESSAGE_BYTES sets the limit", { timeout: 5000 }, async (t) => {
  process.env.MAX_MESSAGE_BYTES = "1000";
  t.after(() => delete process.env.MAX_MESSAGE_BYTES);
  const { alice } = await start(t);

  const disconnected = once(alice, "disconnect");
  alice.emit("new-block-added", { room_id: "room", update: "x".repeat(2000) });

  await disconnected;
});
