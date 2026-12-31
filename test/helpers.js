import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { io as connectClient } from "socket.io-client";

const getFreePort = async () => {
  const probe = createServer().listen(0);
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
};

// Run the server in its own process, so that a crash fails the tests instead of
// being caught by the test runner.
export const startServer = async () => {
  const port = await getFreePort();
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "ignore"],
  });
  await once(child.stdout, "data");
  child.stdout.resume();

  const clients = [];

  const connect = async () => {
    const client = connectClient(`http://127.0.0.1:${port}`, {
      forceNew: true,
      reconnection: false,
    });
    clients.push(client);
    await once(client, "connect");
    return client;
  };

  const join = async (room_id, name) => {
    const client = await connect();
    client.emit("joinRoom", { room_id, name });
    await once(client, "existing-cursor");
    return client;
  };

  const stop = async () => {
    clients.forEach((client) => client.disconnect());
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit");
    }
  };

  return { port, connect, join, stop };
};
