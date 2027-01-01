import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./helpers.js";

test(
  "startup rejects if the child exits before becoming ready",
  { timeout: 5000 },
  async () => {
    await assert.rejects(
      startServer({
        serverArgs: ["--eval", "console.log('Starting'); process.exit(23)"],
      }),
      /Server exited before startup \(code 23, signal null\)/
    );
  }
);

test(
  "startup times out and terminates a stalled child",
  { timeout: 5000 },
  async () => {
    await assert.rejects(
      startServer({
        serverArgs: [
          "--eval",
          // Without cleanup, this child would outlive the test timeout.
          "setTimeout(() => {}, 15000)",
        ],
        startupTimeoutMs: 250,
      }),
      /Server did not become ready within 250ms/
    );
  }
);
