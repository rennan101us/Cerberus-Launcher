import test from "node:test";
import assert from "node:assert/strict";
// @ts-ignore Node ESM test runner requires explicit extension
import {
  generateQueueDetectorScript,
  parseQueueConsoleMessage,
  QUEUE_MESSAGE_PREFIX,
} from "./cloud-queue-detector.ts";

test("Queue detector console message parser", () => {
  assert.equal(parseQueueConsoleMessage("Random log message"), null);
  assert.equal(parseQueueConsoleMessage(QUEUE_MESSAGE_PREFIX + "invalid-json"), null);

  const streamReady = parseQueueConsoleMessage(
    QUEUE_MESSAGE_PREFIX + JSON.stringify({ type: "stream-ready", isReady: true })
  );
  assert.deepEqual(streamReady, { type: "stream-ready", isReady: true });

  const queueUpdate = parseQueueConsoleMessage(
    QUEUE_MESSAGE_PREFIX +
      JSON.stringify({
        type: "queue-update",
        queuePosition: 4,
        estimatedWaitMinutes: 6,
        rawStatusText: "Lugar #4 (3 na frente) • ~6 min",
      })
  );
  assert.equal(queueUpdate?.type, "queue-update");
  assert.equal(queueUpdate?.queuePosition, 4);
  assert.equal(queueUpdate?.estimatedWaitMinutes, 6);
});

test("Queue detector script generator", () => {
  const script = generateQueueDetectorScript();
  assert.ok(script.includes(QUEUE_MESSAGE_PREFIX));
  assert.ok(script.includes("inspectDOM"));
  assert.ok(script.includes("stream-ready"));
});
