import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRunDeepLink,
  parseCerberusDeepLink,
} from "./cerberus-deep-link.js";

test("new game shortcuts use Cerberus and encode the game ID", () => {
  const shortcut = buildRunDeepLink("launchbox", "game + disc");
  assert.match(shortcut, /^cerberus:\/\/run\?/);
  assert.equal(
    parseCerberusDeepLink(shortcut)?.searchParams.get("objectId"),
    "game + disc"
  );
});

test("legacy game shortcuts still work and malformed links are ignored", () => {
  assert.equal(
    parseCerberusDeepLink("hydralauncher://run?shop=steam&objectId=620")?.host,
    "run"
  );
  assert.equal(parseCerberusDeepLink("hydralauncher://profile?id=123"), null);
  assert.equal(
    parseCerberusDeepLink("cerberus://run?shop=unknown&objectId=123"),
    null
  );
  assert.equal(parseCerberusDeepLink("cerberus://run?shop=steam"), null);
  assert.equal(
    parseCerberusDeepLink("https://run?shop=steam&objectId=620"),
    null
  );
  assert.equal(
    parseCerberusDeepLink("cerberus://profile?userId=123")?.host,
    "profile"
  );
});
