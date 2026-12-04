const DESCRIPTION_HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";
const DESCRIPTION_MEDIA_SELECTOR = "img, video";
const DESCRIPTION_MEDIA_SOURCE_SELECTOR = "img, video, source, track";
const DESCRIPTION_RENDERABLE_SELECTOR = [
  DESCRIPTION_HEADING_SELECTOR,
  DESCRIPTION_MEDIA_SELECTOR,
  "p",
  "ul",
  "ol",
  "blockquote",
  "table",
  "pre",
  "hr",
].join(", ");
const DESCRIPTION_DISALLOWED_SELECTORS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
].join(", ");
const DESCRIPTION_PARAGRAPH_BREAK = /(?:\r?\n){2,}/;
const DESCRIPTION_LINE_BREAK = /\r?\n/;

function normalizeDescriptionUrl(url: string) {
  return url.startsWith("http://") ? url.replace("http://", "https://") : url;
}

function isUnsafeDescriptionUrl(url: string) {
  return /^(javascript|data):/i.test(url.trim());
}

function sanitizeDescriptionAttribute(element: Element, attribute: Attr) {
  const name = attribute.name.toLowerCase();
  const value = attribute.value.trim();

  if (name.startsWith("on") || name === "style") {
    element.removeAttribute(attribute.name);
    return;
  }

  if (name !== "href" && name !== "src") {
    return;
  }

  if (!value || isUnsafeDescriptionUrl(value)) {
    element.removeAttribute(attribute.name);
    return;
  }

  element.setAttribute(attribute.name, normalizeDescriptionUrl(value));
}

function normalizeDescriptionMediaElement(
  mediaElement: HTMLImageElement | HTMLVideoElement
) {
  mediaElement.removeAttribute("width");
  mediaElement.removeAttribute("height");
  mediaElement.removeAttribute("style");
  mediaElement.style.maxWidth = "100%";
  mediaElement.style.width = "100%";
  mediaElement.style.height = "auto";
  mediaElement.style.boxSizing = "border-box";
}

function appendDescriptionParagraph(
  document: Document,
  fragment: DocumentFragment,
  block: string
) {
  const lines = block
    .split(DESCRIPTION_LINE_BREAK)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return;
  }

  const paragraph = document.createElement("p");

  lines.forEach((line, index) => {
    if (index > 0) {
      paragraph.appendChild(document.createElement("br"));
    }

    paragraph.appendChild(document.createTextNode(line));
  });

  fragment.appendChild(paragraph);
}

function wrapLooseDescriptionText(document: Document) {
  const looseTextNodes = Array.from(document.body.childNodes).filter(
    (node) =>
      node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim())
  );

  for (const textNode of looseTextNodes) {
    const fragment = document.createDocumentFragment();

    for (const block of (textNode.textContent ?? "").split(
      DESCRIPTION_PARAGRAPH_BREAK
    )) {
      appendDescriptionParagraph(document, fragment, block);
    }

    if (fragment.childNodes.length === 0) {
      continue;
    }

    textNode.replaceWith(fragment);
  }
}

export function preprocessSteamDescriptionDocument(html: string) {
  if (!html) {
    return null;
  }

  const parser = new DOMParser();
  const document = parser.parseFromString(html, "text/html");

  for (const element of document.querySelectorAll(
    DESCRIPTION_DISALLOWED_SELECTORS
  )) {
    element.remove();
  }

  for (const element of document.querySelectorAll("code, pre")) {
    const textNode = document.createTextNode(element.textContent || "");
    element.replaceWith(textNode);
  }

  for (const element of document.querySelectorAll("*")) {
    for (const attribute of Array.from(element.attributes)) {
      sanitizeDescriptionAttribute(element, attribute);
    }
  }

  const images = Array.from(document.querySelectorAll("img"));
  images.forEach((image) => {
    image.loading = "lazy";
    normalizeDescriptionMediaElement(image);
  });

  const videos = Array.from(document.querySelectorAll("video"));
  videos.forEach((video) => {
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    normalizeDescriptionMediaElement(video);
  });

  wrapLooseDescriptionText(document);

  return document;
}

function hasRenderableDescriptionContent(element: Element) {
  const hasText = Boolean(element.textContent?.trim());
  const hasRenderableDescendants =
    element.matches(DESCRIPTION_RENDERABLE_SELECTOR) ||
    Boolean(element.querySelector(DESCRIPTION_RENDERABLE_SELECTOR));

  return hasText || hasRenderableDescendants;
}

function isDescriptionHeadingElement(element: Element) {
  return element.matches(DESCRIPTION_HEADING_SELECTOR);
}

function isDescriptionMediaElement(element: Element) {
  if (element.matches(DESCRIPTION_MEDIA_SELECTOR)) {
    return true;
  }

  const hasMediaDescendant = Boolean(
    element.querySelector(DESCRIPTION_MEDIA_SELECTOR)
  );

  if (!hasMediaDescendant) {
    return false;
  }

  const mediaLessClone = element.cloneNode(true) as Element;
  mediaLessClone
    .querySelectorAll(DESCRIPTION_MEDIA_SOURCE_SELECTOR)
    .forEach((mediaElement) => mediaElement.remove());

  const hasNestedHeading = Boolean(
    element.querySelector(DESCRIPTION_HEADING_SELECTOR)
  );
  const hasNestedTextBlocks = Boolean(
    element.querySelector("p, ul, ol, blockquote, table, pre")
  );
  const hasMeaningfulText = Boolean(mediaLessClone.textContent?.trim());

  return !hasNestedHeading && !hasNestedTextBlocks && !hasMeaningfulText;
}

function isDescriptionStructuralElement(element: Element) {
  return element.matches("hr");
}

export function buildDescriptionSections(document: Document | null) {
  if (!document) {
    return [];
  }

  const elements = Array.from(document.body.children).filter(
    hasRenderableDescriptionContent
  );
  const sections: string[] = [];
  let currentSectionHtml: string[] = [];

  const flushCurrentSection = () => {
    if (currentSectionHtml.length === 0) {
      return;
    }

    sections.push(currentSectionHtml.join(""));
    currentSectionHtml = [];
  };

  for (const element of elements) {
    if (isDescriptionStructuralElement(element)) {
      if (currentSectionHtml.length > 0) {
        currentSectionHtml.push(element.outerHTML);
      }

      continue;
    }

    if (isDescriptionMediaElement(element)) {
      flushCurrentSection();
      sections.push(element.outerHTML);
      continue;
    }

    if (isDescriptionHeadingElement(element)) {
      flushCurrentSection();
      currentSectionHtml.push(element.outerHTML);
      continue;
    }

    currentSectionHtml.push(element.outerHTML);
  }

  flushCurrentSection();

  return sections;
}
