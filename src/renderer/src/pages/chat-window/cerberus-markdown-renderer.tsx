import { useMemo } from "react";
import MarkdownIt from "markdown-it";

const electron = (globalThis as any).electron;

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: true,
});

export interface CerberusMarkdownRendererProps {
  content: string;
}

export function CerberusMarkdownRenderer({
  content,
}: Readonly<CerberusMarkdownRendererProps>) {
  const htmlContent = useMemo(() => {
    if (!content) return "";
    return md.render(content);
  }, [content]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest("a");
    if (!target) return;

    const href = target.getAttribute("href");
    if (!href) return;

    e.preventDefault();

    if (
      href === "cerberus://library" ||
      href === "/library" ||
      href.toLowerCase().includes("library")
    ) {
      void electron?.executeAgentAction?.("navigate_library");
    } else if (/^https?:\/\//i.test(href)) {
      const isBigPicture =
        typeof window !== "undefined" &&
        (window.location.hash.includes("big-picture") ||
          window.location.pathname.includes("big-picture") ||
          Boolean(document.getElementById("big-picture")));
      if (isBigPicture && electron?.browser?.openTab) {
        void electron.browser.openTab(href);
      } else {
        void electron?.openExternal?.(href);
      }
    }
  };

  return (
    <div
      className="cerberus-chat__markdown"
      dangerouslySetInnerHTML={{ __html: htmlContent }}
      onClick={handleClick}
    />
  );
}
