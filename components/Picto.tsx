import type { CSSProperties } from "react";

export type PictoId =
  | "p-agua"
  | "p-comer"
  | "p-bano"
  | "p-duele"
  | "p-dormir"
  | "p-ayuda"
  | "p-frio"
  | "p-si"
  | "p-no"
  | "p-mas"
  | "p-taza"
  | "p-perro"
  | "p-dedo"
  | "av-mama"
  | "av-papa"
  | "av-abuela"
  | "av-juli"
  | "av-tio";

type Props = {
  id: PictoId;
  size?: number | string;
  label?: string;
  className?: string;
  style?: CSSProperties;
};

/** Renders one symbol from the shared sprite in /public/pictos.svg. */
export function Picto({ id, size = 40, label, className, style }: Props) {
  const a11y = label
    ? { role: "img" as const, "aria-label": label }
    : { "aria-hidden": true as const };
  return (
    <svg width={size} height={size} className={className} style={style} {...a11y}>
      <use href={`/pictos.svg#${id}`} />
    </svg>
  );
}
