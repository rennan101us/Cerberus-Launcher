export const SAFE_SCROLL_MARGIN = 96;

export const ROW_TOLERANCE_PX = 24;

export const SCROLL_ANIMATION_DURATION = 180;

export const scrollAnimationFrames = new WeakMap<Element, number>();

export type ScrollBehaviorMode = "keep-visible" | "prefer-center";

export interface RowItem {
  id: string;
  rect: DOMRect;
}

export interface ResolvedScrollTarget {
  container: HTMLElement;
  rect: DOMRect;
  key: string;
}

export function shouldSuppressNavigationAutoScroll(element: HTMLElement) {
  return (
    element.closest("[data-suppress-navigation-autoscroll='true']") !== null
  );
}

export function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function isScrollableElement(element: HTMLElement): boolean {
  const style = globalThis.getComputedStyle(element);
  const overflow = `${style.overflow} ${style.overflowX} ${style.overflowY}`;
  const canScroll = /(auto|scroll|overlay)/.test(overflow);

  return (
    canScroll &&
    (element.scrollHeight > element.clientHeight ||
      element.scrollWidth > element.clientWidth)
  );
}

export function getScrollContainer(element: HTMLElement): HTMLElement {
  let current = element.parentElement;

  while (current && current !== document.body) {
    if (isScrollableElement(current)) {
      return current;
    }

    current = current.parentElement;
  }

  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

export function getContainerRect(container: HTMLElement): DOMRect {
  if (container === document.scrollingElement) {
    return new DOMRect(0, 0, globalThis.innerWidth, globalThis.innerHeight);
  }

  return container.getBoundingClientRect();
}

export function getSafeMargin(containerRect: DOMRect): { x: number; y: number } {
  return {
    x: Math.min(SAFE_SCROLL_MARGIN, Math.max(0, containerRect.width / 2 - 1)),
    y: Math.min(SAFE_SCROLL_MARGIN, Math.max(0, containerRect.height / 2 - 1)),
  };
}

export function getRectCenter(rect: DOMRect) {
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

export function toRowRect(items: RowItem[]): DOMRect {
  const top = Math.min(...items.map((item) => item.rect.top));
  const right = Math.max(...items.map((item) => item.rect.right));
  const bottom = Math.max(...items.map((item) => item.rect.bottom));
  const left = Math.min(...items.map((item) => item.rect.left));

  return new DOMRect(left, top, right - left, bottom - top);
}

export function groupItemsIntoRows(items: RowItem[]) {
  const sortedItems = [...items].sort((leftItem, rightItem) => {
    if (Math.abs(leftItem.rect.top - rightItem.rect.top) > ROW_TOLERANCE_PX) {
      return leftItem.rect.top - rightItem.rect.top;
    }

    return leftItem.rect.left - rightItem.rect.left;
  });

  return sortedItems.reduce<RowItem[][]>((rows, item) => {
    const lastRow = rows.at(-1);

    if (!lastRow) {
      rows.push([item]);
      return rows;
    }

    if (Math.abs(lastRow[0].rect.top - item.rect.top) > ROW_TOLERANCE_PX) {
      rows.push([item]);
      return rows;
    }

    lastRow.push(item);
    lastRow.sort(
      (leftItem, rightItem) => leftItem.rect.left - rightItem.rect.left
    );
    return rows;
  }, []);
}

export function cancelScrollAnimation(container: HTMLElement): void {
  const animationFrame = scrollAnimationFrames.get(container);

  if (animationFrame === undefined) return;

  globalThis.cancelAnimationFrame(animationFrame);
  scrollAnimationFrames.delete(container);
}

export function cancelNavigationAutoScrollForElement(
  element: HTMLElement | null
): void {
  if (!element) return;

  const container = isScrollableElement(element)
    ? element
    : getScrollContainer(element);

  cancelScrollAnimation(container);
}

export function animateNavigationScrollForElement(
  element: HTMLElement | null,
  target: { left?: number; top: number }
): void {
  if (!element) return;

  const container = isScrollableElement(element)
    ? element
    : getScrollContainer(element);

  animateScroll(container, {
    left: target.left ?? container.scrollLeft,
    top: target.top,
  });
}

export function animateScroll(
  container: HTMLElement,
  target: { left: number; top: number }
): void {
  cancelScrollAnimation(container);

  const startLeft = container.scrollLeft;
  const startTop = container.scrollTop;
  const distanceLeft = target.left - startLeft;
  const distanceTop = target.top - startTop;

  if (distanceLeft === 0 && distanceTop === 0) return;

  const startTime = performance.now();

  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = clamp(elapsed / SCROLL_ANIMATION_DURATION, 0, 1);
    const easedProgress = easeOutCubic(progress);

    container.scrollLeft = startLeft + distanceLeft * easedProgress;
    container.scrollTop = startTop + distanceTop * easedProgress;

    if (progress < 1) {
      scrollAnimationFrames.set(
        container,
        globalThis.requestAnimationFrame(step)
      );
      return;
    }

    container.scrollLeft = target.left;
    container.scrollTop = target.top;
    scrollAnimationFrames.delete(container);
  };

  scrollAnimationFrames.set(container, globalThis.requestAnimationFrame(step));
}

export function getKeepVisibleTarget(rect: DOMRect, container: HTMLElement) {
  const containerRect = getContainerRect(container);
  const safeMargin = getSafeMargin(containerRect);

  const safeTop = containerRect.top + safeMargin.y;
  const safeBottom = containerRect.bottom - safeMargin.y;
  const safeLeft = containerRect.left + safeMargin.x;
  const safeRight = containerRect.right - safeMargin.x;

  let deltaY = 0;
  let deltaX = 0;

  if (rect.top < safeTop) {
    deltaY = rect.top - safeTop;
  } else if (rect.bottom > safeBottom) {
    deltaY = rect.bottom - safeBottom;
  }

  if (rect.left < safeLeft) {
    deltaX = rect.left - safeLeft;
  } else if (rect.right > safeRight) {
    deltaX = rect.right - safeRight;
  }

  const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);

  return {
    left: clamp(container.scrollLeft + deltaX, 0, maxLeft),
    top: clamp(container.scrollTop + deltaY, 0, maxTop),
  };
}
