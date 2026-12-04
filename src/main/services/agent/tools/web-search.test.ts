import test from "node:test";
import assert from "node:assert/strict";
import { WebSearchHelper } from "./web-search.js";
import { WalkthroughSearchHelper } from "./walkthrough-search.js";
import { YouTubeSearchHelper } from "./youtube-search.js";

test("WebSearchHelper: extrai título, snippet e url do html de busca DuckDuckGo", () => {
  const sampleHtml = `
    <h2 class="result__title"><a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fstore.steampowered.com%2Fapp%2F1245620%2FELDEN_RING%2F">Elden Ring na Steam</a></h2>
    <a class="result__snippet" href="#">ELDEN RING, desenvolvido pela FromSoftware, Inc. e publicado pela Bandai Namco Entertainment.</a>
    <a class="result__url" href="https://store.steampowered.com/app/1245620/ELDEN_RING/">store.steampowered.com</a>
  `;

  const results = WebSearchHelper.parseHtmlResults(sampleHtml, 3);
  assert.equal(results.length, 1);
  assert.equal(results[0].title, "Elden Ring na Steam");
  assert.match(results[0].snippet, /ELDEN RING, desenvolvido pela FromSoftware/);
  assert.equal(results[0].url, "https://store.steampowered.com/app/1245620/ELDEN_RING/");
});

test("WebSearchHelper: extrai notícias datadas do Google News RSS XML", () => {
  const sampleRss = `
    <rss version="2.0">
      <channel>
        <item>
          <title>Nintendo Switch 2: Specs, Backward Compatibility and Release Details - IGN</title>
          <link>https://www.ign.com/articles/nintendo-switch-2-details</link>
          <pubDate>Mon, 10 Nov 2026 14:30:00 GMT</pubDate>
          <description>&lt;a href="https://www.ign.com"&gt;Nintendo Switch 2 official hardware specs and backward compatibility confirmed.&lt;/a&gt;</description>
          <source url="https://www.ign.com">IGN</source>
        </item>
      </channel>
    </rss>
  `;

  const results = WebSearchHelper.parseGoogleNewsRss(sampleRss, 3);
  assert.equal(results.length, 1);
  assert.equal(results[0].source, "IGN");
  assert.equal(results[0].publishedAt, "2026-11-10");
  assert.match(results[0].title, /Nintendo Switch 2/);
  assert.match(results[0].snippet, /backward compatibility confirmed/);
});

test("WebSearchHelper: otimiza query conversacional e concatena contexto do jogo", () => {
  const optimized = WebSearchHelper.optimizeSearchQuery(
    "E aí Cerberus, me fale sobre o Zelda Ocarina of Time remake?"
  );
  assert.match(optimized, /Zelda Ocarina of Time remake/i);
  assert.doesNotMatch(optimized, /Cerberus/i);

  const withContext = WebSearchHelper.optimizeSearchQuery("quando sai o próximo patch?", "GTA 6");
  assert.match(withContext, /^GTA 6/i);
});

test("WalkthroughSearchHelper: identifica IGN Wikis, Polygon e extrai conteúdo limpo do guia", () => {
  assert.equal(
    WalkthroughSearchHelper.identifySourceLabel("https://www.ign.com/wikis/the-legend-of-zelda-ocarina-of-time/Water_Temple"),
    "IGN Wikis"
  );
  assert.equal(
    WalkthroughSearchHelper.identifySourceLabel("https://www.polygon.com/elden-ring-guide-walkthrough"),
    "Polygon"
  );

  const sampleGuideHtml = `
    <html>
      <body>
        <nav>Menu Ignorar</nav>
        <p>To defeat the Water Temple Boss Morpha in Zelda Ocarina of Time, stand in the corner and use the Longshot to pull the nucleus out of the water tentacles.</p>
        <li>Slash the nucleus repeatedly with the Master Sword while corner-locking it.</li>
      </body>
    </html>
  `;
  const excerpt = WalkthroughSearchHelper.extractReadableArticleExcerpt(sampleGuideHtml);
  assert.match(excerpt, /To defeat the Water Temple Boss Morpha/);
  assert.match(excerpt, /Master Sword/);
});

test("YouTubeSearchHelper: extrai videoId e título real do JSON do YouTube", () => {
  const sampleYtHtml = `
    {"videoRenderer":{"videoId":"dQw4w9WgXcQ","title":{"runs":[{"text":"Zelda Ocarina of Time - Water Temple Full Walkthrough (IGN)"}]}}}
  `;
  const videos = YouTubeSearchHelper.parseYouTubeSearchResults(sampleYtHtml, "Zelda", 3);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].id, "dQw4w9WgXcQ");
  assert.equal(videos[0].title, "Zelda Ocarina of Time - Water Temple Full Walkthrough (IGN)");
});

test("WebSearchHelper: lida graciosamente com html vazio ou sem resultados", () => {
  const empty = WebSearchHelper.parseHtmlResults("", 3);
  assert.deepEqual(empty, []);
});
