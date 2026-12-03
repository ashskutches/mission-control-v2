"use client";

/**
 * Shared look for the Social page: the TONE palette, Pill, Callout, buttons,
 * a modal, and the small hooks and formatters the tabs share. Moved out of
 * page.tsx when Ideas / Posts / Creative became their own files.
 */

import React, { useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader, X } from "lucide-react";

// ── Style atoms ─────────────────────────────────────────────────────────────

export const CARD: React.CSSProperties = {
    background: "var(--bg-card)",
    border: "1px solid var(--border)",
    borderRadius: 14,
    padding: "18px 20px",
    boxShadow: "0 8px 24px rgba(0,0,0,.35), 0 1px 0 rgba(233,141,32,.06)",
};

export const SECT: React.CSSProperties = {
    fontSize: 11, letterSpacing: "0.13em", textTransform: "uppercase",
    color: "rgba(184,180,174,0.3)", fontWeight: 700, margin: "28px 0 12px",
};

export const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

export const TONE = {
    ok:   { fg: "#22c55e", bg: "rgba(34,197,94,.13)" },
    warn: { fg: "#f59e0b", bg: "rgba(245,158,11,.13)" },
    crit: { fg: "#f43f5e", bg: "rgba(244,63,94,.13)" },
    info: { fg: "#4a9eff", bg: "rgba(74,158,255,.13)" },
    idle: { fg: "rgba(184,180,174,0.65)", bg: "rgba(255,255,255,0.04)" },
};
export type Tone = keyof typeof TONE;

export const INPUT: React.CSSProperties = {
    width: "100%", background: "rgba(0,0,0,.25)", color: "var(--text-primary)",
    border: "1px solid rgba(255,255,255,.09)", borderRadius: 8,
    padding: "10px 12px", fontFamily: "inherit", fontSize: 13, resize: "vertical",
    boxSizing: "border-box",
};

export const LABEL: React.CSSProperties = {
    display: "block", fontSize: 10.5, letterSpacing: "0.09em", textTransform: "uppercase",
    color: "rgba(184,180,174,.45)", fontWeight: 700, marginBottom: 6,
};

export function Pill({ tone, children, title }: { tone: Tone; children: React.ReactNode; title?: string }) {
    const t = TONE[tone];
    return (
        <span title={title} style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            fontSize: 10.5, fontWeight: 700, letterSpacing: "0.05em",
            textTransform: "uppercase", padding: "3px 9px", borderRadius: 20,
            color: t.fg, background: t.bg, whiteSpace: "nowrap",
        }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "currentColor" }} />
            {children}
        </span>
    );
}

export function Callout({ tone, title, children, action }: {
    tone: Tone; title: string; children?: React.ReactNode; action?: React.ReactNode;
}) {
    const t = TONE[tone];
    return (
        <div style={{
            display: "flex", gap: 11, alignItems: "flex-start",
            borderRadius: 14, padding: "13px 16px", fontSize: 12.5,
            border: "1px solid rgba(255,255,255,.07)",
            borderLeft: `3px solid ${t.fg}`, background: t.bg,
            color: "var(--text-secondary)", lineHeight: 1.55,
        }}>
            <div style={{ flexGrow: 1, minWidth: 0 }}>
                <strong style={{ display: "block", color: "var(--text-primary)", marginBottom: children ? 2 : 0 }}>{title}</strong>
                {children}
            </div>
            {action && <div style={{ flexShrink: 0 }}>{action}</div>}
        </div>
    );
}

export const Code = ({ children }: { children: React.ReactNode }) => (
    <code style={{
        fontFamily: MONO, fontSize: 11.5, background: "rgba(0,0,0,.25)",
        padding: "1.5px 5px", borderRadius: 4, color: "var(--accent-amber)",
        border: "1px solid rgba(255,255,255,.07)",
    }}>{children}</code>
);

// ── Buttons ─────────────────────────────────────────────────────────────────

type BtnKind = "primary" | "ghost" | "danger" | "subtle";

export function Btn({
    kind = "ghost", icon: Icon, busy, children, small, style, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    kind?: BtnKind; icon?: React.ElementType; busy?: boolean; small?: boolean;
}) {
    const disabled = rest.disabled || busy;
    const look: Record<BtnKind, React.CSSProperties> = {
        primary: { background: "var(--accent-orange)", color: "#1a1a1c", border: "1px solid transparent", boxShadow: "0 2px 12px rgba(233,141,32,.28)" },
        ghost:   { background: "rgba(255,255,255,.04)", color: "var(--text-primary)", border: "1px solid rgba(255,255,255,.09)" },
        danger:  { background: "rgba(244,63,94,.08)", color: "#f43f5e", border: "1px solid rgba(244,63,94,.25)" },
        subtle:  { background: "transparent", color: "var(--text-muted)", border: "1px solid transparent" },
    };
    return (
        <button
            {...rest}
            disabled={disabled}
            style={{
                appearance: "none", cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit",
                fontSize: small ? 11.5 : 12.5, fontWeight: 700, letterSpacing: "0.02em",
                padding: small ? "5px 10px" : "8px 15px", borderRadius: 8,
                display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                opacity: disabled ? 0.5 : 1, transition: "opacity .15s, background .15s",
                ...look[kind], ...style,
            }}
        >
            {busy ? <Loader size={small ? 12 : 13} className="spin" /> : Icon ? <Icon size={small ? 12 : 13} /> : null}
            {children}
        </button>
    );
}

/** A two-state chip, for platform toggles and filters. */
export function Chip({ on, onClick, children, disabled, title }: {
    on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean; title?: string;
}) {
    return (
        <button
            type="button" aria-pressed={on} onClick={onClick} disabled={disabled} title={title}
            style={{
                appearance: "none", cursor: disabled ? "not-allowed" : "pointer",
                fontFamily: "inherit", display: "inline-flex", alignItems: "center", gap: 7,
                background: on ? "rgba(233,141,32,.15)" : "rgba(0,0,0,.25)",
                border: `1px solid ${on ? "var(--accent-orange)" : "rgba(255,255,255,.08)"}`,
                color: on ? "var(--accent-amber)" : "var(--text-secondary)",
                borderRadius: 20, padding: "5px 12px", fontSize: 12, fontWeight: 600,
                opacity: disabled ? 0.45 : 1,
            }}
        >{children}</button>
    );
}

// ── Modal ───────────────────────────────────────────────────────────────────

export function Modal({ open, onClose, title, children, width = 480 }: {
    open: boolean; onClose: () => void; title: string; children: React.ReactNode; width?: number;
}) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                    onClick={onClose}
                    style={{
                        position: "fixed", inset: 0, zIndex: 80, background: "rgba(0,0,0,.6)",
                        backdropFilter: "blur(4px)", display: "grid", placeItems: "center", padding: 16,
                    }}
                >
                    <motion.div
                        role="dialog" aria-modal="true" aria-label={title}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.18 }}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            ...CARD, background: "var(--bg-darker, #141416)", width: "100%", maxWidth: width,
                            maxHeight: "88vh", overflowY: "auto", padding: "18px 20px 20px",
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
                            <strong style={{ fontSize: 15 }}>{title}</strong>
                            <button onClick={onClose} aria-label="Close" style={{
                                marginLeft: "auto", appearance: "none", background: "none", border: 0,
                                color: "var(--text-muted)", cursor: "pointer", padding: 4,
                            }}><X size={16} /></button>
                        </div>
                        {children}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

// ── States ──────────────────────────────────────────────────────────────────

export function Loading({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ ...CARD, display: "flex", alignItems: "center", gap: 10, color: "var(--text-muted)", fontSize: 13 }}>
            <Loader size={15} className="spin" /> {children}
        </div>
    );
}

export function Empty({ icon: Icon, title, children, action }: {
    icon: React.ElementType; title: string; children?: React.ReactNode; action?: React.ReactNode;
}) {
    return (
        <div style={{ ...CARD, textAlign: "center", padding: "40px 22px", color: "var(--text-muted)" }}>
            <div style={{
                width: 44, height: 44, borderRadius: 13, margin: "0 auto 12px", display: "grid", placeItems: "center",
                background: "rgba(233,141,32,.1)", color: "var(--accent-amber)",
            }}><Icon size={20} /></div>
            <strong style={{ fontSize: 14, color: "var(--text-primary)" }}>{title}</strong>
            {children && <p style={{ fontSize: 12.5, margin: "6px auto 0", maxWidth: "58ch", lineHeight: 1.55 }}>{children}</p>}
            {action && <div style={{ marginTop: 16, display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>{action}</div>}
        </div>
    );
}

// ── Hooks ───────────────────────────────────────────────────────────────────

/**
 * Run `fn` every `ms` while `enabled`, paused while the browser tab is hidden
 * and stopped on unmount. Used for the research run and pending images, which
 * both finish on the server in their own time.
 */
export function useVisibleInterval(fn: () => void, ms: number, enabled: boolean) {
    const ref = useRef(fn);
    useEffect(() => { ref.current = fn; }, [fn]);

    useEffect(() => {
        if (!enabled) return;
        let timer: ReturnType<typeof setInterval> | null = null;
        const start = () => { if (!timer) timer = setInterval(() => ref.current(), ms); };
        const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
        const onVis = () => {
            if (document.hidden) stop();
            else { ref.current(); start(); }
        };
        if (!document.hidden) start();
        document.addEventListener("visibilitychange", onVis);
        return () => { stop(); document.removeEventListener("visibilitychange", onVis); };
    }, [ms, enabled]);
}

// ── Platforms & formatting ──────────────────────────────────────────────────

export const PLATFORMS = [
    { id: "instagram", label: "Instagram", ab: "IG", limit: 2200 },
    { id: "facebook",  label: "Facebook",  ab: "FB", limit: 63206 },
    { id: "tiktok",    label: "TikTok",    ab: "TT", limit: 2200 },
] as const;

export const PUBLISHABLE = PLATFORMS.map((p) => p.id) as string[];

export const platformLabel = (id: string) =>
    PLATFORMS.find((p) => p.id === id)?.label ?? id.charAt(0).toUpperCase() + id.slice(1);

export function relTime(iso: string | null | undefined): string {
    if (!iso) return "";
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return "";
    const diff = Date.now() - t;
    const future = diff < 0;
    const s = Math.abs(diff) / 1000;
    const v = s < 60 ? "a moment" : s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`;
    if (v === "a moment") return future ? "in a moment" : "just now";
    return future ? `in ${v}` : `${v} ago`;
}

export function fmtDateTime(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function fmtDate(isoDate: string | null | undefined): string {
    if (!isoDate) return "";
    // A bare YYYY-MM-DD is a calendar date; parse it as local noon so it does not
    // slip a day west of UTC.
    const d = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? new Date(`${isoDate}T12:00:00`) : new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** ISO string to the value a datetime-local input wants (local time). */
export function toLocalInput(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(v: string): string | null {
    if (!v) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export type ToastFn = (title: string, sub?: string, bad?: boolean) => void;
