import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

for (const signal of ["SIGTERM", "SIGINT"]) {
  test(`${signal} stops the server cleanly`, { timeout: 5000 }, async (t) => {
    const child = spawn(process.execPath, ["server.js"], {
      env: { ...process.env, PORT: "0" },
      stdio: ["ignore", "pipe", "ignore"],
    });
    t.after(() => child.kill("SIGKILL"));
    await once(child.stdout, "data");

    const exited = once(child, "exit");
    child.kill(signal);
    assert.deepEqual(await exited, [0, null]);
  });
}
