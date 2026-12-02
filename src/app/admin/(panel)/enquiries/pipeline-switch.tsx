import Link from "next/link";
import { PIPELINES, type Pipeline } from "@/modules/crm/labels";
import { cx } from "@/components/ui";

/** Course enquiries ⇄ Bridal & events. Shown only when the parlour is switched on. */
export function PipelineSwitch({ current, href }: { current: Pipeline; href: (pipeline: Pipeline) => string }) {
  return (
    <div className="mb-4 inline-flex rounded-lg bg-gray-100 p-1 text-sm font-medium" role="tablist" aria-label="Pipeline">
      {(Object.keys(PIPELINES) as Pipeline[]).map((p) => (
        <Link
          key={p}
          href={href(p)}
          role="tab"
          aria-selected={current === p}
          className={cx("rounded-md px-3 py-1.5", current === p ? "bg-white text-gray-950 shadow-sm" : "text-gray-600 hover:text-gray-950")}
        >
          {PIPELINES[p].label}
        </Link>
      ))}
    </div>
  );
}
