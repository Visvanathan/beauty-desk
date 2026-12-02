"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDownIcon } from "@heroicons/react/20/solid";
import { Button, cx, type ButtonVariant } from "@/components/ui";

/**
 * Filament "More" action group. Items stay mounted while the menu is closed
 * (ActionModal portals its dialog to <body>, so it can stay open after the menu closes).
 */
export function Dropdown({ label, variant = "secondary", children, align = "end" }: { label: string; variant?: ButtonVariant; children: ReactNode; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button type="button" variant={variant} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {label}
        <ChevronDownIcon className="-me-1 size-5 text-gray-400" aria-hidden />
      </Button>
      <div
        onClick={() => setOpen(false)}
        className={cx(
          "absolute z-20 mt-2 w-56 rounded-lg bg-white p-1 shadow-lg ring-1 ring-gray-950/5",
          align === "end" ? "right-0" : "left-0",
          !open && "hidden",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** A plain link row in a Dropdown. */
export function DropdownLink({ href, icon, children, newTab }: { href: string; icon?: ReactNode; children: ReactNode; newTab?: boolean }) {
  return (
    <a href={href} target={newTab ? "_blank" : undefined} rel={newTab ? "noopener" : undefined} className="flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2 py-2 text-sm text-gray-700 transition hover:bg-gray-50">
      {icon && <span className="text-gray-400 [&>svg]:size-5" aria-hidden>{icon}</span>}
      {children}
    </a>
  );
}
