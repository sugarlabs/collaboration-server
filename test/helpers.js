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

// Wait for the listening message, not just any output. Reject if the child
// exits, cannot spawn, or never becomes ready; remove every startup listener.
const waitForStartup = (child, port, timeoutMs) =>
  new Promise((resolve, reject) => {
    const readyMessage = `Server's up and running on port ${port} `;
    let output = "";

    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("error", onError);
      child.off("close", onClose);
    };

    const onData = (chunk) => {
      output += chunk.toString();
      if (output.includes(readyMessage)) {
        cleanup();
        resolve();
      } else {
        // Retain enough output to match a readiness message split across chunks.
        output = output.slice(-readyMessage.length);
      }
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onClose = (code, signal) => {
      cleanup();
      reject(
        new Error(`Server exited before startup (code ${code}, signal ${signal})`)
      );
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Server did not become ready within ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", onData);
    child.once("error", onError);
    child.once("close", onClose);
  });

// Run the server in its own process, so that a crash fails the tests instead of
// being caught by the test runner. The startup deadline is shorter than the
// integration test timeout, allowing cleanup even when startup fails.
export const startServer = async ({
  serverArgs = ["server.js"],
  startupTimeoutMs = 4000,
} = {}) => {
  const port = await getFreePort();
  const child = spawn(process.execPath, serverArgs, {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "ignore"],
  });
  const closed = new Promise((resolve) => child.once("close", resolve));
  try {
    await waitForStartup(child, port, startupTimeoutMs);
  } catch (error) {
    child.stdout.resume();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    await closed;
    throw error;
  }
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
    }
    await closed;
  };

  return { port, connect, join, stop };
};
