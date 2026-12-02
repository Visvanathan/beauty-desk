import Link from "next/link";
import type { ComponentProps, ComponentType, ReactNode, SVGProps } from "react";
import { ChevronRightIcon } from "@heroicons/react/20/solid";

/**
 * Admin UI kit, styled after the Filament panel of the original Laravel build
 * (stone grays, primary = brand colour, rounded-xl white sections with a faint ring).
 */

export type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** Join class names, skipping falsy values. */
export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

// ───────────────────────── Buttons ─────────────────────────

const buttonStyles = {
  /** Filament's primary action button (Create, Save, Add product in page headers) */
  primary: "bg-primary-400 text-white shadow-sm hover:bg-primary-500 focus-visible:outline-primary-500",
  /** Solid brand button (dashboard actions, sign in) */
  solid: "bg-primary-600 text-white shadow-sm hover:bg-primary-700 focus-visible:outline-primary-600",
  secondary: "bg-white text-gray-950 shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50",
  danger: "bg-red-600 text-white shadow-sm hover:bg-red-500 focus-visible:outline-red-600",
  ghost: "text-gray-700 hover:bg-gray-100",
  link: "px-0! py-0! text-primary-600 hover:text-primary-700 hover:underline",
};

export type ButtonVariant = keyof typeof buttonStyles;

const buttonBase =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-70";

export function Button({
  variant = "primary",
  icon: IconCmp,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; icon?: Icon }) {
  return (
    <button className={cx(buttonBase, buttonStyles[variant], className)} {...props}>
      {IconCmp && <IconCmp className="size-5" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  icon: IconCmp,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; icon?: Icon }) {
  return (
    <Link className={cx(buttonBase, buttonStyles[variant], className)} {...props}>
      {IconCmp && <IconCmp className="size-5" aria-hidden />}
      {children}
    </Link>
  );
}

// ───────────────────────── Form controls ─────────────────────────

/** Drop the base full width when the caller gives its own width (w-24, w-40…), so the caller's wins. */
const sized = (base: string, className?: string) => (className && /(^|\s)w-/.test(className) ? base.replace("w-full ", "") : base);

const inputBase =
  "block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-gray-950 shadow-sm ring-1 ring-inset ring-gray-950/10 transition placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-primary-600 disabled:bg-gray-50 disabled:text-gray-500";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(sized(inputBase, className), className)} {...props} />;
}

/** Input with a fixed prefix / suffix such as ₹ or g. */
export function AffixInput({ prefix, suffix, className, ...props }: ComponentProps<"input"> & { prefix?: string; suffix?: string }) {
  return (
    <div className={cx("flex rounded-lg bg-white shadow-sm ring-1 ring-inset ring-gray-950/10 focus-within:ring-2 focus-within:ring-primary-600", className)}>
      {prefix && <span className="flex items-center border-r border-gray-950/10 px-3 text-sm text-gray-500">{prefix}</span>}
      <input className="block w-full min-w-0 rounded-lg border-0 bg-transparent px-3 py-2 text-sm text-gray-950 placeholder:text-gray-400 focus:ring-0 focus:outline-none" {...props} />
      {suffix && <span className="flex items-center border-l border-gray-950/10 px-3 text-sm text-gray-500">{suffix}</span>}
    </div>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cx(inputBase, "min-h-24", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cx(sized(inputBase, className), "pr-8", className)} {...props} />;
}

/** Label + control + help text / error, like a Filament field. */
export function Field({
  label,
  htmlFor,
  help,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  help?: ReactNode;
  error?: string | string[];
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const message = Array.isArray(error) ? error[0] : error;
  return (
    <div className={cx("space-y-2", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium leading-6 text-gray-950">
        {label}
        {required && <sup className="font-medium text-red-600">*</sup>}
      </label>
      {children}
      {message ? <p className="text-sm text-red-600">{message}</p> : help ? <p className="text-sm text-gray-500">{help}</p> : null}
    </div>
  );
}

export function Checkbox({ label, help, className, ...props }: ComponentProps<"input"> & { label: string; help?: string }) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-3", className)}>
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-gray-300 accent-primary-600 shadow-sm"
        {...props}
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-5 text-gray-950">{label}</span>
        {help && <span className="mt-1 block text-sm text-gray-500">{help}</span>}
      </span>
    </label>
  );
}

// ───────────────────────── Layout blocks ─────────────────────────

/** A Filament section: white card with an optional icon, heading and description. */
export function Card({
  title,
  description,
  icon: IconCmp,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  description?: ReactNode;
  icon?: Icon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5", className)}>
      {(title || actions) && (
        <header className="flex items-start gap-3 px-6 py-4">
          {IconCmp && <IconCmp className="mt-0.5 size-6 shrink-0 text-gray-400" aria-hidden />}
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-base font-semibold leading-6 text-gray-950">{title}</h2>}
            {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={cx(title || actions ? "border-t border-gray-200 p-6" : "p-6", bodyClassName)}>{children}</div>
    </section>
  );
}

export type Crumb = { label: string; href?: string };

/** Page heading with breadcrumbs, subheading and header actions. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
}) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-2">
            <ol className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-gray-500">
              {breadcrumbs.map((c, i) => (
                <li key={i} className="flex items-center gap-x-2">
                  {i > 0 && <ChevronRightIcon className="size-5 text-gray-400" aria-hidden />}
                  {c.href ? (
                    <Link href={c.href} className="transition hover:text-gray-700">{c.label}</Link>
                  ) : (
                    <span>{c.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <h1 className="text-2xl font-bold tracking-tight text-gray-950 sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-lg text-gray-600">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

const badgeTones = {
  gray: "bg-gray-50 text-gray-600 ring-gray-600/10",
  green: "bg-green-50 text-green-700 ring-green-600/20",
  red: "bg-red-50 text-red-700 ring-red-600/10",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
  brand: "bg-primary-50 text-primary-700 ring-primary-600/20",
};

export type BadgeTone = keyof typeof badgeTones;

export function Badge({ tone = "gray", icon: IconCmp, children }: { tone?: BadgeTone; icon?: Icon; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset", badgeTones[tone])}>
      {IconCmp && <IconCmp className="size-4" aria-hidden />}
      {children}
    </span>
  );
}

export function Alert({ tone = "red", children }: { tone?: "red" | "green" | "amber"; children: ReactNode }) {
  const styles = {
    red: "bg-red-50 text-red-800 ring-red-600/20",
    green: "bg-green-50 text-green-800 ring-green-600/20",
    amber: "bg-amber-50 text-amber-800 ring-amber-600/20",
  };
  return <div role="status" className={cx("rounded-xl px-4 py-3 text-sm ring-1 ring-inset", styles[tone])}>{children}</div>;
}

/** Filament-style table card. `toolbar` sits above the header row, `footer` below the rows. */
export function Table({
  head,
  children,
  empty,
  emptyText,
  emptyIcon,
  toolbar,
  footer,
}: {
  head: ReactNode[];
  children: ReactNode;
  /** Heading shown under the header row when there are no rows */
  empty?: string;
  emptyText?: string;
  emptyIcon?: Icon;
  toolbar?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-950/5">
      {toolbar && <div className="flex flex-wrap items-center justify-end gap-3 border-b border-gray-200 px-4 py-3">{toolbar}</div>}
      <div className="overflow-x-auto">
        <table className="w-full table-auto divide-y divide-gray-200 text-start">
          <thead className="bg-gray-50">
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className="px-3 py-3.5 text-start text-sm font-semibold whitespace-nowrap text-gray-950 first:ps-6 last:pe-6">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 whitespace-nowrap text-sm text-gray-950 [&_td]:px-3 [&_td]:py-4 [&_td:first-child]:ps-6 [&_td:last-child]:pe-6">
            {children}
          </tbody>
        </table>
      </div>
      {empty && <EmptyState title={empty} text={emptyText} icon={emptyIcon} />}
      {footer && <div className="border-t border-gray-200 px-4 py-3">{footer}</div>}
    </div>
  );
}

export function EmptyState({ title, text, icon: IconCmp }: { title: string; text?: string; icon?: Icon }) {
  return (
    <div className="px-6 py-12 text-center">
      {IconCmp && (
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-gray-100">
          <IconCmp className="size-6 text-gray-500" aria-hidden />
        </div>
      )}
      <p className="text-base font-semibold text-gray-950">{title}</p>
      {text && <p className="mt-1 text-sm text-gray-500">{text}</p>}
    </div>
  );
}
