import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { io } from "socket.io-client";
import { startServer } from "./helpers.js";

const project = JSON.stringify(
  Array.from({ length: 2000 }, (_, i) => [i, ["number", { value: i }], 0, 0, [i - 1]])
);

const joinOverWebSocket = async (t, server, options) => {
  const client = io(`http://127.0.0.1:${server.port}`, {
    forceNew: true,
    reconnection: false,
    transports: ["websocket"],
    ...options,
  });
  t.after(() => client.disconnect());
  await once(client, "connect");
  client.emit("joinRoom", { room_id: "room", name: "user" });
  await once(client, "existing-cursor");
  return client;
};

test("projects are compressed and arrive unchanged", { timeout: 5000 }, async (t) => {
  const server = await startServer();
  t.after(server.stop);
  const sender = await joinOverWebSocket(t, server);
  // Clients that cannot compress get the same project.
  const plain = await joinOverWebSocket(t, server, { perMessageDeflate: false });
  const receiver = await joinOverWebSocket(t, server);

  const { _socket: connection } = receiver.io.engine.transport.ws;
  const before = connection.bytesRead;
  const received = [receiver, plain].map((client) => once(client, "block-value-updated"));
  sender.emit("block-value-updated", { room_id: "room", update: project });

  assert.deepEqual(await Promise.all(received), [[project], [project]]);
  assert.ok(connection.bytesRead - before < project.length / 2);
});
