import type { ReactNode } from "react";
import { Glass } from "@glisse";
import { StarIcon } from "../icons";

export function Avatar({ name, hue, size = 40 }: { name: string; hue: number; size?: number }) {
  const initial = Array.from(name)[0]?.toUpperCase() ?? "?";
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 60) % 360} 70% 40%))`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontWeight: 700,
        fontSize: size * 0.42,
        flexShrink: 0,
        boxShadow: "0 4px 14px rgb(0 0 0 / 0.25)",
      }}
    >
      {initial}
    </div>
  );
}

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "hsl(45 90% 55%)" }}>
      <StarIcon width={13} height={13} fill="currentColor" />
      {rating.toFixed(1)}
    </span>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <Glass variant="regular" className="gloss-card" style={{ borderRadius: 20, padding: 16, ...style }}>
      {children}
    </Glass>
  );
}

export function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 17, fontWeight: 700 }}>{title}</div>
        {sub && <div style={{ fontSize: 13, opacity: 0.6, marginTop: 2 }}>{sub}</div>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: 40, opacity: 0.6 }}>
      {icon}
      <div style={{ fontSize: 14 }}>{text}</div>
    </div>
  );
}
