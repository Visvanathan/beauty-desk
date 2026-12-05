"use client";

import { useState } from "react";
import { CheckIcon, ClipboardDocumentIcon, ExclamationTriangleIcon } from "@heroicons/react/20/solid";
import { cx } from "@/components/ui";

type App = { key: string; name: string; steps: string[]; note: string };

/** "Your academy's link" with a copy button, then the Claude / ChatGPT steps in tabs. */
export function ConnectGuide({ link, linkIsPublic, apps }: { link: string; linkIsPublic: boolean; apps: App[] }) {
  const [active, setActive] = useState(apps[0].key);
  const [copied, setCopied] = useState(false);
  const app = apps.find((a) => a.key === active) ?? apps[0];

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="p-5">
      <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Your academy&apos;s link</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-3 py-2 text-sm text-gray-950 ring-1 ring-gray-950/10">{link}</code>
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-500"
        >
          {copied ? <CheckIcon className="size-4" /> : <ClipboardDocumentIcon className="size-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      {!linkIsPublic && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-800 ring-1 ring-amber-200">
          <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" />
          <span>This link only works on this computer, so Claude and ChatGPT can&apos;t reach it. Open this page on the live website and copy the link from there.</span>
        </div>
      )}

      <div className="mt-5 inline-flex rounded-xl bg-gray-100 p-1" role="tablist">
        {apps.map((a) => (
          <button
            key={a.key}
            type="button"
            role="tab"
            aria-selected={a.key === active}
            onClick={() => setActive(a.key)}
            className={cx("rounded-lg px-4 py-1.5 text-sm font-semibold transition", a.key === active ? "bg-white text-gray-950 shadow-sm" : "text-gray-500 hover:text-gray-700")}
          >
            {a.name}
          </button>
        ))}
      </div>

      <ol className="mt-4 divide-y divide-gray-950/5 rounded-xl ring-1 ring-gray-950/5">
        {app.steps.map((text, i) => (
          <li key={i} className="flex items-start gap-3 px-4 py-3 text-sm text-gray-700 [&_b]:font-semibold [&_b]:text-gray-950">
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-semibold text-primary-700">{i + 1}</span>
            <span className="min-w-0 flex-1" dangerouslySetInnerHTML={{ __html: text }} />
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-gray-500 [&_b]:font-semibold [&_b]:text-gray-700" dangerouslySetInnerHTML={{ __html: app.note }} />

      <p className="mt-3 text-xs text-gray-500">
        Once connected, it shows up under <span className="font-semibold">Connected apps</span> on this page.
      </p>
    </div>
  );
}
