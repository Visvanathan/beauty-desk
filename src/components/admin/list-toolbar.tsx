import Link from "next/link";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { cx } from "@/components/ui";

/** Search box in the table toolbar. Keeps the other query params (tab, filters) as hidden fields. */
export function TableSearch({ q, keep = {}, placeholder = "Search" }: { q: string; keep?: Record<string, string | undefined>; placeholder?: string }) {
  return (
    <form role="search" className="w-full sm:w-72">
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 shadow-sm ring-1 ring-gray-950/10 focus-within:ring-2 focus-within:ring-primary-600">
        <MagnifyingGlassIcon className="size-5 text-gray-400" aria-hidden />
        <input name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="w-full border-0 bg-transparent p-0 text-sm placeholder:text-gray-400 focus:ring-0 focus:outline-none" />
      </label>
    </form>
  );
}

/** Filament-style table footer: "Showing x to y of z results", per-page links and Previous / Next. */
export function TablePagination({
  page,
  perPage,
  total,
  href,
}: {
  page: number;
  perPage: number;
  total: number;
  href: (params: { page?: number; perPage?: number }) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, page * perPage);
  const btn = "rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-gray-950/10 shadow-sm bg-white hover:bg-gray-50";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-gray-700">
        Showing <span className="font-medium">{from}</span> to <span className="font-medium">{to}</span> of <span className="font-medium">{total}</span> results
      </p>
      <div className="flex items-center gap-1 rounded-lg bg-white text-sm shadow-sm ring-1 ring-gray-950/10">
        <span className="border-r border-gray-950/10 px-3 py-1.5 text-gray-500">Per page</span>
        {[10, 25, 50].map((n) => (
          <Link key={n} href={href({ perPage: n, page: 1 })} className={cx("px-2.5 py-1.5", n === perPage ? "font-semibold text-primary-600" : "text-gray-700 hover:text-gray-950")}>
            {n}
          </Link>
        ))}
      </div>
      <div className="flex gap-2">
        {page > 1 && <Link href={href({ page: page - 1 })} className={btn}>Previous</Link>}
        {page < pages && <Link href={href({ page: page + 1 })} className={btn}>Next</Link>}
      </div>
    </div>
  );
}
