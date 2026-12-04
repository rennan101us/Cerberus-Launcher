import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";

export interface CataloguePaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export interface VisiblePageRange {
  start: number;
  end: number;
  showLeadingJump: boolean;
  showTrailingJump: boolean;
}

export function getVisiblePageRange(page: number, totalPages: number) {
  const visiblePages = 5;
  let start = Math.max(1, page - 1);
  let end = start + visiblePages - 1;

  if (end > totalPages) {
    end = totalPages;
    start = Math.max(1, end - visiblePages + 1);
  }

  const showTrailingJump = end < totalPages;
  const showLeadingJump = !showTrailingJump && start > 1;

  return {
    start,
    end,
    showLeadingJump,
    showTrailingJump,
  } satisfies VisiblePageRange;
}

export function PaginationArrow({
  direction,
}: Readonly<{ direction: "left" | "right" }>) {
  return direction === "left" ? (
    <CaretLeftIcon size={18} weight="bold" aria-hidden="true" />
  ) : (
    <CaretRightIcon size={18} weight="bold" aria-hidden="true" />
  );
}

export function PaginationDoubleArrow({
  direction,
}: Readonly<{ direction: "left" | "right" }>) {
  return (
    <span className="catalogue-pagination__double-arrow">
      <PaginationArrow direction={direction} />
      <PaginationArrow direction={direction} />
    </span>
  );
}
