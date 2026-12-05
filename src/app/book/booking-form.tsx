"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircleIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { requestBooking } from "@/modules/parlour/public-actions";
import { dayOpen, lastBookableDay, slotsFor, type BookingCalendar } from "@/modules/parlour/booking-slots";
import { btn, field, Photo } from "@/components/public-site";
import { cx } from "@/components/ui";

type Service = { id: number; name: string; price: string; durationMin: number; image: string | null };

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const label = "text-[11px] font-bold uppercase tracking-[0.18em] text-muted";

const monthOf = (iso: string) => iso.slice(0, 7);
const monthTitle = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const dayTitle = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const timeTitle = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const addMonths = (ym: string, n: number) => {
  const d = new Date(`${ym}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/** Days of a month as a Monday-first grid, blanks before the 1st. */
function monthGrid(ym: string): (string | null)[] {
  const first = new Date(`${ym}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
}

export function BookingForm({ services, signedInAs, picked, calendar }: { services: Service[]; signedInAs: string | null; picked?: number; calendar: BookingCalendar }) {
  const [state, action, pending] = useActionState(requestBooking, undefined);
  const firstOpen = useMemo(() => {
    for (let i = 0; i <= calendar.daysAhead; i++) {
      const d = new Date(`${calendar.today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      const iso = d.toISOString().slice(0, 10);
      if (dayOpen(iso, calendar)) return iso;
    }
    return null;
  }, [calendar]);

  const [serviceId, setServiceId] = useState(picked ? String(picked) : "");
  const [date, setDate] = useState<string | null>(firstOpen);
  const [time, setTime] = useState("");
  const [month, setMonth] = useState(monthOf(firstOpen ?? calendar.today));

  const service = services.find((s) => String(s.id) === serviceId);
  const slots = date ? slotsFor(date, calendar) : [];
  const minMonth = monthOf(calendar.today);
  const maxMonth = monthOf(lastBookableDay(calendar));
  const pickDate = (d: string) => {
    setDate(d);
    setMonth(monthOf(d));
    if (!slotsFor(d, calendar).includes(time)) setTime("");
  };

  if (state?.sent) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-line bg-card p-10 text-center">
        <CheckCircleIcon className="mx-auto size-14 text-green-500" aria-hidden />
        <h2 className="mt-4 font-serif text-3xl font-semibold text-secondary">Request sent</h2>
        <p className="mt-2 text-muted">
          {service ? `${service.name}, ` : ""}
          {date ? dayTitle(date) : ""}
          {time ? ` at ${timeTitle(time)}` : ""}. We&apos;ll call or WhatsApp you shortly to confirm.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="grid items-start gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden"><input name="company" tabIndex={-1} autoComplete="off" /></div>
      <input type="hidden" name="date" value={date ?? ""} />
      <input type="hidden" name="time" value={time} />

      {/* 01 · the service and who is booking */}
      <div className="space-y-8">
        <div>
          <p className={label}>01 / Your service</p>
          <select name="serviceId" required value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={cx(field, "mt-4 font-serif text-xl")}>
            <option value="" disabled>Pick a service</option>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.price}</option>)}
          </select>
        </div>

        {service && (
          <div className="overflow-hidden rounded-3xl border border-line bg-card">
            {service.image && <Photo src={service.image} className="aspect-[4/3]" />}
            <div className="flex items-baseline justify-between gap-4 p-6">
              <div>
                <h2 className="font-serif text-3xl font-semibold text-secondary">{service.name}</h2>
                <p className="mt-2 flex items-center gap-2 text-sm text-muted"><ClockIcon className="size-4 text-primary" aria-hidden />{service.durationMin} minute appointment</p>
              </div>
              <p className="whitespace-nowrap font-serif text-2xl font-semibold text-primary">{service.price}</p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {signedInAs ? (
            <p className="text-sm text-muted">Booking as <span className="font-semibold text-secondary">{signedInAs}</span></p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block"><span className="text-sm font-medium text-secondary">Your name</span><input name="name" autoComplete="name" required className={cx(field, "mt-1.5")} /></label>
                <label className="block"><span className="text-sm font-medium text-secondary">Mobile number</span><input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98400 12345" required className={cx(field, "mt-1.5")} /></label>
              </div>
              <p className="text-xs text-muted">Been here before? <Link href="/login?as=client" className="font-semibold text-primary">Log in</Link> to see your appointments and bills.</p>
            </>
          )}
          <label className="block"><span className="text-sm font-medium text-secondary">Anything else</span><textarea name="notes" rows={2} maxLength={800} className={cx(field, "mt-1.5")} /></label>
        </div>
      </div>

      {/* 02 · the calendar and times, 03 · confirm */}
      <div className="rounded-3xl bg-accent/60 p-6 sm:p-10">
        <p className={label}>02 / Choose your time</p>
        <h2 className="mt-4 font-serif text-4xl font-semibold leading-tight text-secondary">A little time.<br /><em className="font-normal text-primary">Just for you.</em></h2>

        {!firstOpen ? (
          <p className="mt-8 text-muted">No times are open online right now. Please call or WhatsApp us to book.</p>
        ) : (
          <>
            <p className={cx(label, "mt-8")}>Your date</p>
            <div className="mt-3 flex items-center justify-between border-y border-secondary/10 py-3">
              <button type="button" onClick={() => setMonth(addMonths(month, -1))} disabled={month <= minMonth} aria-label="Previous month" className="rounded-full p-2 text-secondary hover:bg-card disabled:opacity-30"><ChevronLeftIcon className="size-5" /></button>
              <p className="font-serif text-xl text-secondary" aria-live="polite">{monthTitle(month)}</p>
              <button type="button" onClick={() => setMonth(addMonths(month, 1))} disabled={month >= maxMonth} aria-label="Next month" className="rounded-full p-2 text-secondary hover:bg-card disabled:opacity-30"><ChevronRightIcon className="size-5" /></button>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((w, i) => <span key={i} className="py-2 text-[11px] font-semibold text-muted">{w}</span>)}
              {monthGrid(month).map((d, i) => {
                if (!d) return <span key={i} />;
                const open = dayOpen(d, calendar);
                const on = d === date;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={!open}
                    onClick={() => pickDate(d)}
                    aria-pressed={on}
                    aria-label={dayTitle(d)}
                    className={cx(
                      "aspect-square rounded-xl text-sm transition",
                      on ? "bg-secondary font-semibold text-white" : open ? "text-secondary hover:bg-card" : "text-muted/40",
                      d === calendar.today && !on && "ring-1 ring-primary/40",
                    )}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>

            <div className="mt-8 flex items-baseline justify-between">
              <p className={label}>Your time</p>
              {date && <p className="text-xs text-muted">{dayTitle(date)}</p>}
            </div>
            {date ? (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTime(t)}
                    aria-pressed={t === time}
                    className={cx("rounded-xl border px-2 py-3 text-sm transition", t === time ? "border-secondary bg-secondary font-semibold text-white" : "border-secondary/15 bg-card/60 text-secondary hover:border-primary")}
                  >
                    {timeTitle(t)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">Pick a day first.</p>
            )}
          </>
        )}

        <div className="mt-8 border-t border-secondary/10 pt-6">
          <p className={label}>03 / Confirm</p>
          <div className="mt-3 flex items-baseline justify-between gap-4">
            <p className="font-serif text-2xl text-secondary">{service?.name ?? "Pick a service"}</p>
            {service && <p className="whitespace-nowrap font-serif text-2xl font-semibold text-secondary">{service.price}</p>}
          </div>
          {date && time && <p className="mt-1 text-sm text-muted">{dayTitle(date)} at {timeTitle(time)}</p>}
          {state?.error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
          <button type="submit" disabled={pending || !service || !date || !time} className={cx(btn, "mt-6 w-full py-4")}>
            {pending ? "Sending…" : !service ? "Pick a service" : !date || !time ? "Pick a day and time" : "Request this appointment"}
          </button>
          <p className="mt-3 text-center text-xs text-muted">No payment now. We&apos;ll call or WhatsApp you to confirm.</p>
        </div>
      </div>
    </form>
  );
}
