import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DownloadIcon, PlusIcon, SyncIcon } from "@primer/octicons-react";

export function ExtraName({
  name,
  tooltip,
  tooltipId,
}: Readonly<{ name: string; tooltip: string; tooltipId: string }>) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () =>
      setTruncated(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [name]);
  return (
    <span
      ref={ref}
      className="epic-install-modal__extra-name"
      {...(truncated
        ? { "data-tooltip-id": tooltipId, "data-tooltip-content": tooltip }
        : {})}
    >
      {name}
    </span>
  );
}

export function EpicInstallSubmitLabel({
  starting,
  queue,
}: Readonly<{ starting: boolean; queue: boolean }>) {
  const { t } = useTranslation("game_details");
  if (starting)
    return (
      <>
        <SyncIcon className="download-settings-modal__loading-spinner" />
        {t("loading")}
      </>
    );
  if (queue)
    return (
      <>
        <PlusIcon />
        {t("add_to_queue")}
      </>
    );
  return (
    <>
      <DownloadIcon />
      {t("download_now")}
    </>
  );
}

export function useListHasMore(open: boolean, length: number) {
  const listRef = useRef<HTMLUListElement>(null);
  const [hasMore, setHasMore] = useState(false);
  const measure = () => {
    const list = listRef.current;
    setHasMore(
      !!list && list.scrollTop + list.clientHeight < list.scrollHeight - 1
    );
  };
  useEffect(() => {
    const list = listRef.current;
    if (!list) return setHasMore(false);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [open, length]);
  return { listRef, hasMore, measure };
}
