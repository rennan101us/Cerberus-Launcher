import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizePostUrl,
  classifyPcPortEntry,
  createPcPortEntryId,
  parseExclusiveRepacksIndexHtml,
  parseExclusiveRepacksPostHtml,
} from "./pc-port-parser.js";

describe("pc-port-parser", () => {
  it("parses WordPress post links from index and deduplicates canonical URLs", () => {
    const html = `
      <main><article><div class="entry-content">
        <ul>
          <li><a href="https://game-repack.site/2026/10/16/bloodborne/">Bloodborne: Complete Edition</a></li>
          <li><a href="https://game-repack.site/2026/10/16/bloodborne">Bloodborne Duplicate</a></li>
          <li><a href="https://game-repack.site/2026/10/22/killzone-shadow-fall/">Killzone Shadow Fall (v01.81)</a></li>
          <li><a href="https://game-repack.site/exclusive-repacks/">Self link</a></li>
          <li><a href="https://wordpress.org/">WordPress</a></li>
        </ul>
      </div></article></main>
    `;

    const items = parseExclusiveRepacksIndexHtml(html);
    assert.equal(items.length, 2);
    assert.equal(
      items[0].canonicalPostUrl,
      "https://game-repack.site/2026/10/16/bloodborne/"
    );
    assert.equal(items[1].title, "Killzone Shadow Fall (v01.81)");
  });

  it("produces deterministic IDs from canonical post URLs to avoid duplicates on re-sync", () => {
    const id1 = createPcPortEntryId(
      "https://game-repack.site/2026/10/16/bloodborne"
    );
    const id2 = createPcPortEntryId(
      "https://GAME-REPACK.SITE/2026/10/16/bloodborne/?ref=1#top"
    );
    assert.equal(id1, id2);
    assert.equal(
      canonicalizePostUrl("https://GAME-REPACK.SITE/2026/10/16/bloodborne"),
      "https://game-repack.site/2026/10/16/bloodborne/"
    );
  });

  it("includes identifiable PC ports and excludes entries without port signals", () => {
    const bloodborne = classifyPcPortEntry(
      "Bloodborne: Complete Edition [DODI Repack]",
      "Bloodborne running natively on Windows 10 and 11. The original PlayStation 4 game runs directly on your PC."
    );
    assert.equal(bloodborne.isPcPort, true);
    assert.ok(bloodborne.signals.length > 0);

    const theOrder = classifyPcPortEntry(
      "The Order: 1886 (PC Recompiled)",
      "PS4 exclusive PC Port running natively on Windows 11 with Vulkan."
    );
    assert.equal(theOrder.isPcPort, true);

    const genericPcGame = classifyPcPortEntry(
      "Cyberpunk 2077 (v2.12 + DLCs) [DODI Repack]",
      "Open-world action-adventure RPG set in Night City. Repack Size: 55 GB."
    );
    assert.equal(genericPcGame.isPcPort, false);

    const minimalUnknown = classifyPcPortEntry(
      "The Legend of Zelda: Ocarina of Time",
      "Run lichii.exe and follow steps shown. Download Links."
    );
    assert.equal(minimalUnknown.isPcPort, false);
  });

  it("separates Cerberus-compatible download URIs from exclusively external hosters", () => {
    const compatiblePostHtml = `
      <article>
        <h1>Bloodborne: Complete Edition (v1.09) [DODI Repack]</h1>
        <div class="entry-content">
          <img src="https://i8.imageban.ru/out/2024/09/26/bloodborne.jpg" />
          <p>Bloodborne For PC running natively on Windows 11. Repack Size: 24.9 GB</p>
          <a href="https://filekeeper.net/htwo8tp5ydb4/Bloodborne.torrent">Torrent</a>
          <a href="https://www.swiftuploads.com/1k0embjAmVb4/file">Mirror</a>
          <a href="https://youtu.be/Pa1tw203JwU">Video</a>
        </div>
      </article>
    `;

    const parsedCompatible = parseExclusiveRepacksPostHtml(
      compatiblePostHtml,
      "https://game-repack.site/2026/10/16/bloodborne/",
      "Bloodborne"
    );
    assert.equal(parsedCompatible.isPcPort, true);
    assert.equal(parsedCompatible.version, "v1.09");
    assert.equal(parsedCompatible.fileSize, "24.9 GB");
    assert.deepEqual(parsedCompatible.compatibleUris, [
      "https://filekeeper.net/htwo8tp5ydb4/Bloodborne.torrent",
    ]);
    assert.deepEqual(parsedCompatible.externalUris, [
      "https://www.swiftuploads.com/1k0embjAmVb4/file",
    ]);

    const externalOnlyPostHtml = `
      <article>
        <h1>Killzone Shadow Fall (v01.81) [DODI Repack]</h1>
        <div class="entry-content">
          <p>PS4 exclusive PC Port running natively on Windows 11. Size: 31.2 GB</p>
          <a href="https://www.swiftuploads.com/vdZxG5XPzVjK/file">Swift</a>
          <a href="https://www.filecrypt.cc/Container/F07DC0B091.html">Filecrypt</a>
        </div>
      </article>
    `;

    const parsedExternalOnly = parseExclusiveRepacksPostHtml(
      externalOnlyPostHtml,
      "https://game-repack.site/2026/10/22/killzone-shadow-fall/",
      "Killzone Shadow Fall"
    );
    assert.equal(parsedExternalOnly.isPcPort, true);
    assert.equal(parsedExternalOnly.compatibleUris.length, 0);
    assert.equal(parsedExternalOnly.externalUris.length, 2);
  });
});
