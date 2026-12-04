import assert from "node:assert/strict";
import test from "node:test";
import {
  parseSteamRemotePlayInvite,
  SteamRemotePlayService,
} from "./steam-remote-play-service.js";

const inviteUrl = "https://s.team/together/invite/123abc";
const friendSteamId64 = "76561198000000000";

test("accepts a Steam Remote Play link and rejects unrelated links", () => {
  assert.equal(parseSteamRemotePlayInvite(` ${inviteUrl} `), inviteUrl);
  assert.equal(
    parseSteamRemotePlayInvite("https://s.team.example/together/invite/123abc"),
    null
  );
  assert.equal(
    parseSteamRemotePlayInvite(
      "https://s.team@host.test/together/invite/123abc"
    ),
    null
  );
  assert.equal(
    parseSteamRemotePlayInvite("https://s.team/chat/invite/123abc"),
    null
  );
});

test("reports a social invite as sent only after the Steam message resolves", async () => {
  const calls: string[][] = [];
  const sendMessage = async (...args: string[]) => {
    calls.push(args);
  };
  const result = await SteamRemotePlayService.sendRemotePlayInvite(
    { friendSteamId64, inviteUrl },
    sendMessage
  );
  assert.deepEqual(result, { success: true, messageSent: true });
  assert.deepEqual(calls, [[friendSteamId64, inviteUrl]]);
  assert.deepEqual(
    await SteamRemotePlayService.sendRemotePlayInvite(
      { friendSteamId64, inviteUrl },
      async () => {
        throw new Error("offline");
      }
    ),
    { success: false, messageSent: false, error: "send_failed" }
  );
  assert.deepEqual(
    await SteamRemotePlayService.sendRemotePlayInvite(
      { friendSteamId64, inviteUrl: "https://wrong.test/" },
      sendMessage
    ),
    { success: false, messageSent: false, error: "invalid_invite" }
  );
  assert.equal(calls.length, 1);
});

test("reports Steam process availability as a boolean", async () => {
  assert.equal(
    typeof (await SteamRemotePlayService.isSteamRunning()),
    "boolean"
  );
});
