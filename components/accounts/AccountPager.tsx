"use client";

import { pageCount } from "@/components/accounts/pagination";

export default function AccountPager({
  page,
  total,
  size,
  onPage,
  label,
}: {
  page: number;
  total: number;
  size: number;
  onPage: (page: number) => void;
  label: string;
}) {
  if (total <= size) return null;
  const pages = pageCount(total, size);
  const current = Math.min(page, pages);
  const from = (current - 1) * size + 1;
  const to = Math.min(total, current * size);
  return (
    <div className="account-pager" aria-label={label}>
      <span>
        {from}–{to} of {total}
      </span>
      <div className="account-pager-actions">
        <button type="button" disabled={current <= 1} onClick={() => onPage(current - 1)}>
          Prev
        </button>
        {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
          <button
            key={number}
            type="button"
            className={number === current ? "is-current" : ""}
            aria-current={number === current ? "page" : undefined}
            onClick={() => onPage(number)}
          >
            {number}
          </button>
        ))}
        <button type="button" disabled={current >= pages} onClick={() => onPage(current + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
