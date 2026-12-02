"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { FormState } from "@/modules/team/schemas";
import { Alert, Button, cx, type ButtonVariant } from "@/components/ui";

const noop = () => () => {};

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

/**
 * A Filament-style header / row action: a button that opens a modal (or slide-over)
 * with a small form, runs a Server Action, closes on success and shows a toast.
 * Fields are passed as children; with no children it is a plain "Are you sure?" confirmation.
 */
export function ActionModal({
  label,
  icon,
  variant = "secondary",
  iconOnly,
  title,
  description,
  submitLabel = "Confirm",
  submitVariant = "solid",
  action,
  children,
  slideOver,
  formId,
  selectionFrom,
  triggerClassName,
  disabledText,
  menuItem,
}: {
  label: string;
  /** A rendered icon element, e.g. <PhotoIcon /> (components can't be passed to a Client Component). */
  icon?: ReactNode;
  variant?: ButtonVariant;
  /** Show only the icon (table row actions); the label becomes the tooltip. */
  iconOnly?: boolean;
  title?: string;
  description?: ReactNode;
  submitLabel?: string;
  submitVariant?: ButtonVariant;
  action: Action;
  children?: ReactNode;
  slideOver?: boolean;
  /** id of the form, so inputs elsewhere on the page (bulk-select checkboxes) can join it with form="…" */
  formId?: string;
  /**
   * Bulk action that shares row checkboxes with other bulk actions: the ticked
   * input[form=selectionFrom] values are added to this action's form data.
   */
  selectionFrom?: string;
  triggerClassName?: string;
  /** When set, the modal opens with this message instead of the form (e.g. "Select some orders first"). */
  disabledText?: string;
  /** Render the trigger as a row in a <Dropdown> menu. */
  menuItem?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [formKey, setFormKey] = useState(0);
  const [blocked, setBlocked] = useState<string>();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  // On success: close, reset the form, show a toast, and clear the state so old errors don't linger.
  const [state, run, pending] = useActionState(async (prev: FormState, formData: FormData): Promise<FormState> => {
    if (selectionFrom) {
      document.querySelectorAll<HTMLInputElement>(`input[form="${selectionFrom}"]:checked`).forEach((el) => formData.append(el.name, el.value));
    }
    const result = await action(prev, formData);
    if (!result?.ok) return result;
    ref.current?.close();
    setFormKey((k) => k + 1);
    showToast(result.ok);
    return undefined;
  }, undefined);

  const open = () => {
    const group = selectionFrom ?? formId;
    if (disabledText && group) {
      const picked = document.querySelectorAll(`input[form="${group}"]:checked`).length;
      setBlocked(picked ? undefined : disabledText);
    }
    ref.current?.showModal();
  };
  const e = state?.errors;

  return (
    <>
      {menuItem ? (
        <button type="button" onClick={open} className={cx("flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2 py-2 text-sm text-gray-700 transition hover:bg-gray-50", triggerClassName)}>
          {icon && <span className="text-gray-400 [&>svg]:size-5" aria-hidden>{icon}</span>}
          {label}
        </button>
      ) : iconOnly ? (
        <button type="button" onClick={open} title={label} aria-label={label} className={cx("rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600", triggerClassName)}>
          {icon && <span className="[&>svg]:size-5" aria-hidden>{icon}</span>}
        </button>
      ) : (
        <Button type="button" variant={variant} onClick={open} className={triggerClassName}>
          {icon && <span className="-ms-0.5 [&>svg]:size-5" aria-hidden>{icon}</span>}
          {label}
        </Button>
      )}

      {mounted && createPortal(
      <dialog
        ref={ref}
        onClick={(ev) => ev.target === ref.current && ref.current?.close()}
        className={cx(
          "m-0 max-h-none max-w-none bg-transparent p-0 backdrop:bg-gray-950/50 open:flex",
          slideOver ? "ms-auto h-dvh w-full max-w-xl" : "inset-0 m-auto w-full max-w-lg px-4",
        )}
      >
        <form
          key={formKey}
          id={formId}
          action={run}
          className={cx("flex w-full flex-col bg-white text-left shadow-xl ring-1 ring-gray-950/5", slideOver ? "h-full" : "my-auto max-h-[90dvh] rounded-xl")}
        >
          <header className={cx("flex items-start gap-3 px-6 pt-6", slideOver && "border-b border-gray-200 pb-5")}>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-gray-950">{title ?? label}</h2>
              {description && <div className="mt-1 text-sm text-gray-500">{description}</div>}
            </div>
            <button type="button" onClick={() => ref.current?.close()} className="-m-1.5 rounded-lg p-1.5 text-gray-400 hover:text-gray-500" aria-label="Close">
              <XMarkIcon className="size-5" />
            </button>
          </header>

          <div className={cx("space-y-4 overflow-y-auto px-6", children || blocked ? "py-5" : "py-2", slideOver && "flex-1")}>
            {blocked ? (
              <p className="text-sm text-gray-600">{blocked}</p>
            ) : (
              <>
                {state?.error && <Alert>{state.error}</Alert>}
                {e && Object.keys(e).length > 0 && !state?.error && <Alert>{Object.values(e).flat()[0]}</Alert>}
                {children}
              </>
            )}
          </div>

          <footer className={cx("flex gap-3 px-6 pb-6", slideOver ? "border-t border-gray-200 pt-4" : "pt-2", !slideOver && !children && "justify-end")}>
            {!blocked && (
              <Button type="submit" variant={submitVariant} disabled={pending}>
                {pending ? "Working…" : submitLabel}
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => ref.current?.close()}>
              {blocked ? "Close" : "Cancel"}
            </Button>
          </footer>
        </form>
      </dialog>,
      document.body,
      )}
    </>
  );
}

export type ToastTone = "success" | "warning" | "danger";

/** Show a notification. It lives in <Toaster/> (admin shell), so it survives the trigger unmounting. */
export function showToast(text: string, tone: ToastTone = "success") {
  window.dispatchEvent(new CustomEvent("admin-toast", { detail: { text, tone } }));
}

const TOAST_ICON = {
  success: <CheckCircleIcon className="size-6 shrink-0 text-green-500" aria-hidden />,
  warning: <ExclamationTriangleIcon className="size-6 shrink-0 text-amber-500" aria-hidden />,
  danger: <XCircleIcon className="size-6 shrink-0 text-red-500" aria-hidden />,
};

/** Filament-style success notifications, top right. Mounted once in the admin shell. */
export function Toaster() {
  const [toasts, setToasts] = useState<{ id: number; text: string; tone: ToastTone }[]>([]);
  useEffect(() => {
    const onToast = (e: Event) => {
      const id = Date.now() + Math.random();
      const d = (e as CustomEvent<string | { text: string; tone: ToastTone }>).detail;
      const toast = typeof d === "string" ? { text: d, tone: "success" as const } : d;
      setToasts((t) => [...t, { id, ...toast }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), toast.tone === "success" ? 4000 : 7000);
    };
    window.addEventListener("admin-toast", onToast);
    return () => window.removeEventListener("admin-toast", onToast);
  }, []);
  if (!toasts.length) return null;
  return (
    <div className="fixed right-4 top-4 z-[60] space-y-3">
      {toasts.map((t) => (
        <div key={t.id} role="status" className="flex w-80 items-start gap-3 rounded-xl bg-white p-4 shadow-lg ring-1 ring-gray-950/5">
          {TOAST_ICON[t.tone]}
          <p className="flex-1 text-sm font-medium text-gray-950">{t.text}</p>
          <button type="button" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))} className="text-gray-400 hover:text-gray-500" aria-label="Close">
            <XMarkIcon className="size-5" />
          </button>
        </div>
      ))}
    </div>
  );
}
