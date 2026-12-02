import { cx } from "./ui";

/** Trailing words set on the second line in tracked capitals, e.g. "Glow Beauty | ACADEMY". */
const SUFFIX = /\s+(academy|institute|school|studio|salon|college|lounge)$/i;

/**
 * The academy's logo: the uploaded image when there is one, otherwise the built-in
 * logo — the name in an elegant serif (an emblem will be added later). Coloured with
 * theme tokens, so it follows the brand colours in Settings.
 */
export function Wordmark({
  name,
  logo,
  caption = "Admin",
  size = "md",
  className,
}: {
  name: string;
  logo?: string | null;
  caption?: string;
  size?: "md" | "lg";
  className?: string;
}) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt={name} className={cx(size === "lg" ? "h-12" : "h-9", "w-auto", className)} />;
  }

  const trimmed = name.trim();
  const match = trimmed.match(SUFFIX);
  const title = match ? trimmed.slice(0, match.index) : trimmed;
  const sub = [match?.[1], caption].filter(Boolean).join(" · ");
  // A one-word CamelCase name ("BeautyDesk") is set two-tone: "Beauty" upright, "Desk" in brand-colour italic.
  const camel = title.match(/^(\p{Lu}\p{Ll}+)(\p{Lu}\p{Ll}+)$/u);

  return (
    <span className={cx("logo", size === "lg" && "logo-lg", className)} aria-label={[name, caption].filter(Boolean).join(" ")} role="img">
      <span className="logo-text" aria-hidden>
        <b>{camel ? <>{camel[1]}<i>{camel[2]}</i></> : title}</b>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  );
}
