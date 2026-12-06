"use client";

import { useEffect, useRef, useState } from "react";

/** The WhatsApp logo (Simple Icons path), white on the green button. */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

/**
 * Floating WhatsApp button on every public page (from the Branzia landing site). Tapping it opens a
 * small chat window: a greeting, quick replies and a message box, each sending to wa.me/{number}.
 * Without JavaScript the button is a plain link to WhatsApp.
 */
export function WhatsAppChat({ number, name, salon }: { number: string; name: string; salon: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const toggle = useRef<HTMLAnchorElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const url = `https://wa.me/${number}`;

  const replies = [
    { label: "Course details and fees", message: `Hi ${name}, I'd like to know about your courses and fees.` },
    { label: "Book a free demo class", message: `Hi ${name}, I'd like to book a free demo class.` },
    ...(salon ? [{ label: "Book a salon appointment", message: `Hi ${name}, I'd like to book an appointment.` }] : []),
    { label: "Something else", message: `Hi ${name}, I have a question.` },
  ];

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  const send = (message: string) => {
    window.open(`${url}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
    setText("");
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    input.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="fixed right-[max(20px,env(safe-area-inset-right))] bottom-[max(20px,env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-3 print:hidden">
      {open && (
        <section id="wa-box" aria-label={`Chat with ${name} on WhatsApp`} className="flex max-h-[calc(100vh-110px)] w-[min(352px,calc(100vw-40px))] flex-col overflow-hidden rounded-2xl bg-[#f0f0f0] shadow-2xl ring-1 ring-black/5">
          <div className="flex flex-none items-center gap-2.5 bg-[#075e54] px-3.5 py-3 text-white">
            <span className="grid size-10 flex-none place-items-center rounded-full bg-white text-[#075e54]">
              <WhatsAppIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <strong className="block truncate text-[15px] leading-5 font-semibold">{name}</strong>
              <small className="block text-[13px] leading-5 opacity-85">Ask us anything on WhatsApp</small>
            </div>
            <button type="button" onClick={close} aria-label="Close chat" className="ml-auto size-8.5 flex-none cursor-pointer rounded-[10px] text-2xl leading-none hover:bg-white/15 focus-visible:bg-white/15">
              ×
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#e5ddd5] px-3.5 py-4">
            <p className="w-fit max-w-[88%] rounded-[14px_14px_14px_4px] bg-white px-3.5 py-2.5 text-[15px] leading-snug text-gray-900 shadow-sm">
              👋 Welcome to {name}! How can we help you today?
            </p>
            <div className="mt-3.5 grid gap-2">
              {replies.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => send(r.message)}
                  className="w-full cursor-pointer rounded-xl border border-black/8 bg-white px-3.5 py-2.5 text-left text-[15px] leading-tight font-medium text-gray-900 transition-colors hover:bg-[#e7f8ee] hover:text-[#075e54] focus-visible:bg-[#e7f8ee] focus-visible:text-[#075e54] motion-reduce:transition-none"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <form
            className="flex flex-none items-end gap-2 px-3 py-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) send(text.trim());
              else input.current?.focus();
            }}
          >
            <textarea
              ref={input}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends; Shift+Enter starts a new line
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              aria-label="Your message"
              placeholder="Type your message…"
              className="max-h-24 min-w-0 flex-1 resize-none rounded-[19px] bg-white px-3.5 py-2 text-base leading-snug text-gray-900 outline-none focus:ring-2 focus:ring-[#25d366]/40"
            />
            <button type="submit" aria-label="Send on WhatsApp" title="Send on WhatsApp" className="grid size-9.5 flex-none cursor-pointer place-items-center rounded-full bg-[#25d366] text-white hover:bg-[#1ebe5b] focus-visible:bg-[#1ebe5b]">
              <svg viewBox="0 0 24 24" className="size-4.5" fill="currentColor" aria-hidden>
                <path d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            </button>
          </form>
        </section>
      )}
      <a
        ref={toggle}
        href={url}
        target="_blank"
        rel="noopener"
        role="button"
        aria-controls="wa-box"
        aria-expanded={open}
        aria-label="Chat on WhatsApp"
        title="Chat on WhatsApp"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          setOpen((o) => !o);
        }}
        className="grid size-14.5 place-items-center rounded-full bg-[#25d366] text-white shadow-[0_10px_24px_-8px_rgba(31,26,23,0.55)] transition-[background-color,translate] duration-200 hover:-translate-y-0.5 hover:bg-[#1ebe5b] focus-visible:-translate-y-0.5 focus-visible:bg-[#1ebe5b] motion-reduce:transition-none"
      >
        <WhatsAppIcon className="size-7.5" />
      </a>
    </div>
  );
}
