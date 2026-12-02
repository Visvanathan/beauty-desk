"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { changeStage } from "@/modules/crm/actions";
import { STAGE_STRIPE, TEMPERATURES, stageTone, type Temperature } from "@/modules/crm/labels";
import { showToast } from "@/components/admin/action-modal";
import { Alert, Button, Field, Textarea, cx } from "@/components/ui";
import { StageFields, type StageOption } from "../lead-forms";

export type BoardCard = {
  id: number;
  name: string;
  phone: string;
  courses: string;
  owner: string | null;
  followUp: string | null;
  late: boolean;
  temperature: Temperature | null;
  hasFollowUp: boolean;
};

export type BoardColumn = StageOption & { color: string; total: number; cards: BoardCard[] };

/**
 * Pipeline board: drag a card to another column. Lost asks for the reason, visit stages for the
 * time, and a lead without a follow-up asks for one. Admitted can't be dropped on by hand.
 */
export function Board({ columns: initial, lostReasons, canEdit, wonByHand }: { columns: BoardColumn[]; lostReasons: string[]; canEdit: boolean; /** bridal: Done is set by hand */ wonByHand?: boolean }) {
  const router = useRouter();
  const [columns, setColumns] = useState(initial);
  const [dragging, setDragging] = useState<{ cardId: number; from: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [ask, setAsk] = useState<{ card: BoardCard; from: number; to: number } | null>(null);
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const stages = columns.map(({ id, name, isWon, isLost, asksVisit }) => ({ id, name, isWon, isLost, asksVisit }));

  // keep in step with the server after a refresh
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setColumns(initial);
  }

  const move = (cardId: number, from: number, to: number) =>
    setColumns((cols) => {
      const card = cols.find((c) => c.id === from)?.cards.find((c) => c.id === cardId);
      if (!card) return cols;
      return cols.map((c) =>
        c.id === from ? { ...c, total: c.total - 1, cards: c.cards.filter((x) => x.id !== cardId) } : c.id === to ? { ...c, total: c.total + 1, cards: [card, ...c.cards] } : c,
      );
    });

  const drop = (to: number) => {
    setOver(null);
    if (!dragging || dragging.from === to) return setDragging(null);
    const target = columns.find((c) => c.id === to)!;
    const source = columns.find((c) => c.id === dragging.from)!;
    const card = source.cards.find((c) => c.id === dragging.cardId)!;
    setDragging(null);
    if (target.isWon && !wonByHand) return showToast(`“${target.name}” is set by an admission, not by hand.`, "warning");
    if (source.isWon && !wonByHand) return showToast("This lead is already admitted.", "warning");

    if (target.isLost || target.asksVisit || !card.hasFollowUp || source.isLost) {
      setError(undefined);
      setAsk({ card, from: source.id, to });
      dialog.current?.showModal();
      return;
    }
    move(card.id, source.id, to);
    const fd = new FormData();
    fd.set("stageId", String(to));
    startTransition(async () => {
      const r = await changeStage(card.id, undefined, fd);
      if (r?.ok) showToast(r.ok);
      else {
        move(card.id, to, source.id);
        showToast(r?.error ?? "Couldn't move the lead.", "danger");
      }
      router.refresh();
    });
  };

  const submitAsk = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ask) return;
    const r = await changeStage(ask.card.id, undefined, new FormData(e.currentTarget));
    if (!r?.ok) return setError(r?.error ?? Object.values(r?.errors ?? {})[0]?.[0] ?? "Couldn't move the lead.");
    move(ask.card.id, ask.from, ask.to);
    dialog.current?.close();
    setAsk(null);
    showToast(r.ok);
    router.refresh();
  };

  return (
    <>
      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4">
        {columns.map((col) => (
          <section
            key={col.id}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              setOver(col.id);
            }}
            onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              drop(col.id);
            }}
            className={cx("flex w-72 shrink-0 flex-col rounded-xl bg-gray-100/80 ring-1 ring-gray-950/5 transition", over === col.id && (col.isWon && !wonByHand ? "ring-2 ring-red-300" : "bg-primary-50 ring-2 ring-primary-400"))}
          >
            <header className="flex items-center gap-2 px-3 pt-3 pb-2">
              <span className={cx("size-2.5 rounded-full", STAGE_STRIPE[stageTone(col.color)])} aria-hidden />
              <h2 className="flex-1 text-sm font-semibold text-gray-950">{col.name}</h2>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-gray-950/5">{col.total}</span>
            </header>
            <ul className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2" style={{ maxHeight: "calc(100dvh - 18rem)" }}>
              {col.cards.map((card) => (
                <li
                  key={card.id}
                  draggable={canEdit && (!col.isWon || wonByHand)}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(card.id));
                    setDragging({ cardId: card.id, from: col.id });
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={cx("rounded-lg bg-white p-3 shadow-sm ring-1 ring-gray-950/5", canEdit && (!col.isWon || wonByHand) && "cursor-grab active:cursor-grabbing", dragging?.cardId === card.id && "opacity-50")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/admin/enquiries/${card.id}`} className="text-sm font-medium text-gray-950 hover:text-primary-600" draggable={false}>
                      {card.name}
                    </Link>
                    {card.temperature && <span className={cx("mt-1 size-2 shrink-0 rounded-full", { HOT: "bg-red-500", WARM: "bg-amber-400", COLD: "bg-sky-400" }[card.temperature])} title={TEMPERATURES[card.temperature].label} />}
                  </div>
                  <p className="text-xs text-gray-500">{card.phone}</p>
                  {card.courses && <p className="mt-1 truncate text-xs text-gray-600">{card.courses}</p>}
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className={cx("truncate", card.owner ? "text-gray-500" : "text-amber-600")}>{card.owner ?? "Unassigned"}</span>
                    {card.followUp && <span className={cx("shrink-0", card.late ? "font-medium text-red-600" : "text-gray-500")}>{card.followUp}</span>}
                  </div>
                </li>
              ))}
              {col.total > col.cards.length && (
                <li className="px-1 py-1 text-center text-xs text-gray-500">
                  <Link href={`/admin/enquiries?tab=all&stage=${col.id}`} className="hover:text-primary-600">+{col.total - col.cards.length} more in the list</Link>
                </li>
              )}
            </ul>
          </section>
        ))}
      </div>

      <dialog ref={dialog} onClose={() => setAsk(null)} className="inset-0 m-auto w-full max-w-lg bg-transparent px-4 backdrop:bg-gray-950/50">
        {ask && (
          <form onSubmit={submitAsk} className="rounded-xl bg-white text-left shadow-xl ring-1 ring-gray-950/5">
            <header className="flex items-start gap-3 px-6 pt-6">
              <div className="flex-1">
                <h2 className="text-base font-semibold text-gray-950">Move {ask.card.name}</h2>
                <p className="mt-1 text-sm text-gray-500">To {columns.find((c) => c.id === ask.to)?.name}</p>
              </div>
              <button type="button" onClick={() => dialog.current?.close()} className="-m-1.5 rounded-lg p-1.5 text-gray-400 hover:text-gray-500" aria-label="Close">
                <XMarkIcon className="size-5" />
              </button>
            </header>
            <div className="space-y-4 px-6 py-5">
              {error && <Alert>{error}</Alert>}
              <StageFields key={`${ask.card.id}-${ask.to}`} stages={stages} lostReasons={lostReasons} currentStageId={ask.from} initialStageId={ask.to} allowWon={wonByHand} />
              <Field label="Note (optional)" htmlFor="board-note">
                <Textarea id="board-note" name="note" rows={2} className="min-h-0" />
              </Field>
            </div>
            <footer className="flex gap-3 px-6 pb-6">
              <Button type="submit" variant="solid">Move</Button>
              <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>Cancel</Button>
            </footer>
          </form>
        )}
      </dialog>
    </>
  );
}
