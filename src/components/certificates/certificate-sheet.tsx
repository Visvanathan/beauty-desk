import type { CSSProperties, ReactNode } from "react";
import { FIELD_KEYS, type FieldKey, type TemplateField } from "@/modules/certificates/rules";

export const FONTS: Record<TemplateField["font"], string> = {
  serif: "Georgia, 'Times New Roman', serif",
  sans: "'Helvetica Neue', Arial, sans-serif",
  script: "'Great Vibes', 'Segoe Script', 'Brush Script MT', 'Lucida Handwriting', cursive",
};

/** Where a field sits: its x / y is the anchor (centre, left or right edge by its alignment). */
export function fieldStyle(f: TemplateField): CSSProperties {
  const shift = f.align === "left" ? "0" : f.align === "right" ? "-100%" : "-50%";
  return {
    position: "absolute",
    left: `${f.x}%`,
    top: `${f.y}%`,
    transform: `translate(${shift}, -50%)`,
    textAlign: f.align,
    whiteSpace: "nowrap",
  };
}

/**
 * One certificate page: the background with each field placed on it. Sizes are in % of the page width
 * (container query units), so the same template looks the same in the designer preview, on screen and
 * on paper. `renderField` lets the designer wrap fields to drag them.
 */
export function CertificateSheet({
  background,
  orientation,
  fields,
  values,
  className,
  renderField,
}: {
  background: string | null;
  orientation: "LANDSCAPE" | "PORTRAIT";
  fields: TemplateField[];
  values: Partial<Record<FieldKey, string>>;
  className?: string;
  renderField?: (f: TemplateField, content: ReactNode) => ReactNode;
}) {
  return (
    <div
      className={className}
      style={{
        position: "relative",
        aspectRatio: orientation === "LANDSCAPE" ? "297 / 210" : "210 / 297",
        containerType: "inline-size",
        overflow: "hidden",
        backgroundColor: "#fff",
        backgroundImage: background ? `url("${background}")` : "linear-gradient(135deg, #fdf8f3, #f6ece4)",
        backgroundSize: "100% 100%",
      }}
    >
      {!background && <div style={{ position: "absolute", inset: "3cqw", border: "0.35cqw double #c9a27a" }} aria-hidden />}
      {fields.map((f) => {
        const value = values[f.key] ?? "";
        const isImage = FIELD_KEYS[f.key].kind === "image";
        const content = isImage ? (
          value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt={FIELD_KEYS[f.key].label} style={{ width: `${f.width}cqw`, maxHeight: `${f.width}cqw`, objectFit: "contain", display: "block", borderRadius: f.key === "student_photo" ? "0.6cqw" : undefined }} />
          ) : null
        ) : (
          <span style={{ fontSize: `${f.size}cqw`, color: f.color, fontFamily: FONTS[f.font], fontWeight: f.bold ? 700 : 400, lineHeight: 1.2 }}>{value}</span>
        );
        return renderField ? (
          <div key={f.key} style={fieldStyle(f)}>{renderField(f, content)}</div>
        ) : content ? (
          <div key={f.key} style={fieldStyle(f)}>{content}</div>
        ) : null;
      })}
    </div>
  );
}
