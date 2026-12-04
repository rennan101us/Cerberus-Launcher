import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DatanodesApi,
  isLikelyDatanodesDownloadUrl,
} from "./datanodes.ts";
import { isLikelyVikingFileDownloadUrl } from "./vikingfile.ts";

describe("Hoster URL validation (standalone)", () => {
  it("extracts Datanodes file code and filename", () => {
    const res = DatanodesApi.extractFileCode(
      "https://datanodes.to/abc123xyz/My%20Game.rar"
    );
    assert.deepEqual(res, { code: "abc123xyz", fileName: "My Game.rar" });
    assert.equal(DatanodesApi.extractFileCode("https://datanodes.to/download"), null);
  });

  it("rejects non-file assets and self URLs for Datanodes", () => {
    const uri = "https://datanodes.to/abc123xyz/game.rar";
    assert.equal(isLikelyDatanodesDownloadUrl(uri, uri), false);
    assert.equal(
      isLikelyDatanodesDownloadUrl("https://datanodes.to/download", uri),
      false
    );
    assert.equal(
      isLikelyDatanodesDownloadUrl("https://cdn.datanodes.to/app.css", uri),
      false
    );
    assert.equal(
      isLikelyDatanodesDownloadUrl(
        "https://dl42.datanodes.to/d/token123/game.rar",
        uri
      ),
      true
    );
  });

  it("rejects third-party asset CDNs for VikingFile", () => {
    const uri = "https://vikingfile.com/f/xyz987";
    assert.equal(isLikelyVikingFileDownloadUrl(uri, uri), false);
    assert.equal(
      isLikelyVikingFileDownloadUrl(
        "https://cdn.jsdelivr.net/npm/bootstrap@5/dist/css/bootstrap.min.css",
        uri
      ),
      false
    );
    assert.equal(
      isLikelyVikingFileDownloadUrl(
        "https://cdnjs.cloudflare.com/ajax/libs/foo.js",
        uri
      ),
      false
    );
    assert.equal(
      isLikelyVikingFileDownloadUrl(
        "https://dl.vikingfile.com/download/xyz987/game.7z",
        uri
      ),
      true
    );
  });
});
