import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getScrollBehaviorMode,
  resolveScrollTarget,
} from "./focus-auto-scroll-part-2.js";
import type { FocusNode, FocusRegion } from "../../services";

function makeFakeElement(opts: {
  rect: DOMRect;
  parentElement?: HTMLElement | null;
  scrollWidth?: number;
  clientWidth?: number;
  scrollHeight?: number;
  clientHeight?: number;
}) {
  return {
    parentElement: opts.parentElement ?? null,
    scrollWidth: opts.scrollWidth ?? 1000,
    clientWidth: opts.clientWidth ?? 1000,
    scrollHeight: opts.scrollHeight ?? 2000,
    clientHeight: opts.clientHeight ?? 800,
    getBoundingClientRect: () => opts.rect,
  } as unknown as HTMLElement;
}

describe("focus-auto-scroll horizontal stability", () => {
  it("keeps scroll behavior as keep-visible when moving across items in a non-overflowing horizontal region", () => {
    const prevGetComputedStyle = globalThis.getComputedStyle;
    const prevDocument = globalThis.document;

    const scrollContainer = makeFakeElement({
      rect: { top: 0, left: 0, right: 1200, bottom: 800, width: 1200, height: 800 } as DOMRect,
      scrollWidth: 1200,
      clientWidth: 1200,
      scrollHeight: 2400,
      clientHeight: 800,
    });

    const elA = makeFakeElement({
      rect: { top: 100, left: 20, right: 200, bottom: 280, width: 180, height: 180 } as DOMRect,
      parentElement: scrollContainer,
    });
    const elB = makeFakeElement({
      rect: { top: 100, left: 220, right: 400, bottom: 280, width: 180, height: 180 } as DOMRect,
      parentElement: scrollContainer,
    });

    (globalThis as unknown as { document: unknown }).document = {
      body: {},
      scrollingElement: scrollContainer,
      documentElement: scrollContainer,
    };
    (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle = () => ({
      overflow: "auto",
      overflowX: "hidden",
      overflowY: "auto",
    });

    try {
      const region: FocusRegion = {
        id: "music-recommended-artists",
        orientation: "horizontal",
        autoScrollMode: "item",
        parentRegionId: null,
      } as FocusRegion;

      const nodeA: FocusNode = {
        id: "artist-0",
        regionId: region.id,
        navigationState: "active",
        getElement: () => elA,
      } as FocusNode;

      const nodeB: FocusNode = {
        id: "artist-1",
        regionId: region.id,
        navigationState: "active",
        getElement: () => elB,
      } as FocusNode;

      const targetA = resolveScrollTarget({
        node: nodeA,
        nodes: [nodeA, nodeB],
        regions: [region],
      });
      const targetB = resolveScrollTarget({
        node: nodeB,
        nodes: [nodeA, nodeB],
        regions: [region],
      });

      assert.ok(targetA);
      assert.ok(targetB);
      assert.equal(targetA.key, "region:music-recommended-artists");
      assert.equal(targetB.key, "region:music-recommended-artists");
      assert.equal(getScrollBehaviorMode(targetB, targetA), "keep-visible");
    } finally {
      (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle = prevGetComputedStyle;
      (globalThis as unknown as { document: unknown }).document = prevDocument;
    }
  });
});
