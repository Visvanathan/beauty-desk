"use client";

import { useState } from "react";
import { Input } from "@/components/ui";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function ThemeColorFields({ id, label, value, fallback }: { id: string; label: string; value: string; fallback: string }) {
  const [current, setCurrent] = useState(value);
  const pickerValue = HEX.test(current) ? current : fallback;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <input
        type="color"
        value={pickerValue}
        className="h-10 w-12 cursor-pointer rounded-lg border border-gray-950/10 bg-white p-1"
        aria-label={`${label} picker`}
        onChange={(event) => setCurrent(event.currentTarget.value)}
      />
      <Input
        id={id}
        name={id}
        value={current}
        onChange={(event) => setCurrent(event.currentTarget.value)}
        placeholder="Use theme default"
        className="max-w-40 font-mono"
        aria-describedby={`${id}-color-preview`}
      />
      <span id={`${id}-color-preview`} className="inline-flex items-center gap-2 text-xs text-gray-500">
        <span className="size-5 rounded-full border border-gray-950/10" style={{ backgroundColor: pickerValue }} aria-hidden="true" />
        {HEX.test(current) ? current.toUpperCase() : `Theme default · ${fallback.toUpperCase()}`}
      </span>
    </div>
  );
}
