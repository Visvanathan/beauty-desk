"use client";

import { useState } from "react";
import { Checkbox } from "./ui";

/** File input with a preview of the current / chosen image and an optional "remove" tick box. */
export function ImageInput({ name, current, removable = true }: { name: string; current?: string | null; removable?: boolean }) {
  const [preview, setPreview] = useState<string | null>(current ?? null);

  return (
    <div className="flex items-start gap-4">
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <span className="text-xs text-slate-400">No image</span>
        )}
      </div>
      <div className="space-y-2">
        <input
          type="file"
          name={name}
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-slate-200"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            setPreview(f ? URL.createObjectURL(f) : (current ?? null));
          }}
        />
        <p className="text-xs text-slate-500">JPG, PNG, WebP or GIF, up to 5 MB.</p>
        {removable && current && <Checkbox name={`remove${name[0].toUpperCase()}${name.slice(1)}`} label="Remove image" />}
      </div>
    </div>
  );
}
