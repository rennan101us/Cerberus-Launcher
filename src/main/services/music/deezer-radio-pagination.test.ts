import assert from "node:assert/strict";
import test from "node:test";
import { getDeezerRadioShelves } from "./deezer-catalogue.ts";

test("Deezer radio stops at the final partial page and keeps stable category IDs", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const path = new URL(input).pathname;
    if (path === "/radio/lists") {
      return Response.json({
        data: [1, 2, 3, 4].map((id) => ({ id, title: String(id) })),
      });
    }
    return Response.json({ data: [{ id: 99, title: "Faixa" }] });
  });

  assert.deepEqual(
    (await getDeezerRadioShelves(0)).map(({ id }) => id),
    ["deezer-radio-1", "deezer-radio-2", "deezer-radio-3"]
  );
  assert.deepEqual(
    (await getDeezerRadioShelves(1)).map(({ id }) => id),
    ["deezer-radio-4"]
  );
  assert.deepEqual(await getDeezerRadioShelves(2), []);
});
