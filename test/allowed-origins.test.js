import { test } from "node:test";
import assert from "node:assert/strict";
import { io } from "socket.io-client";
import { startServer } from "./helpers.js";

const LISTED = "http://localhost:3000";
const OTHER = "http://other.example";

const canConnect = (port, transport, origin) =>
  new Promise((resolve) => {
    const client = io(`http://127.0.0.1:${port}`, {
      forceNew: true,
      reconnection: false,
      transports: [transport],
      extraHeaders: origin ? { origin } : {},
    });
    const done = (connected) => {
      client.disconnect();
      resolve(connected);
    };
    client.on("connect", () => done(true));
    client.on("connect_error", () => done(false));
  });

const start = async (t, allowed) => {
  process.env.ALLOWED_ORIGINS = allowed;
  const server = await startServer();
  t.after(server.stop);
  return server.port;
};

for (const transport of ["polling", "websocket"]) {
  test(`only listed origins connect (${transport})`, { timeout: 5000 }, async (t) => {
    const port = await start(t, `${LISTED}, https://second.example`);
    assert.equal(await canConnect(port, transport, LISTED), true);
    assert.equal(await canConnect(port, transport, "https://second.example"), true);
    assert.equal(await canConnect(port, transport, OTHER), false);
    // Programs that are not browsers send no origin.
    assert.equal(await canConnect(port, transport), true);
  });

  for (const setting of ["", "*"]) {
    test(`any origin connects with "${setting}" (${transport})`, { timeout: 5000 }, async (t) => {
      const port = await start(t, setting);
      assert.equal(await canConnect(port, transport, OTHER), true);
    });
  }
}
