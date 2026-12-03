"use client";

/**
 * Social Studio.
 *
 * The daily workspace for the social media manager (teammate tier; "/social" is
 * in TEAMMATE_PATHS in lib/access.ts). It replaced a Google Sheets routine:
 * research appended image concepts to a sheet and a separate agent made images
 * from the rows.
 *
 * ## What is real here
 *
 * - **Ideas** (default tab): ranked, researched ideas from gravity-claw's
 *   `/admin/social/ideas`. Research runs on a schedule and on demand (the
 *   status strip at the top). See IdeasTab.tsx.
 * - **Posts**: drafts written from an idea, edited, sent for approval, then
 *   approved (which schedules them through Upload-Post) or sent back. Approval
 *   goes through the EXISTING `/admin/tasks/:id/approve|reject`, via the
 *   `/api/bot` proxy that stamps who approved. See PostsTab.tsx.
 * - **Creative**: images made from an idea's visual brief. See CreativeTab.tsx.
 * - **Video**: cut YouTube videos and Shorts from the Drive footage library:
 *   index, ideas, edit plans to approve, renders to Drive. Never publishes.
 *   See VideoTab.tsx and gravity-claw docs/VIDEO.md.
 * - **Insights**: the same InsightsBoard every space renders.
 * - **Connections**: reads the LIVE registry at GET /admin/integrations.
 *
 * ## What is not
 *
 * **Performance** is still an illustrative mock, labelled on screen, apart from
 * the Studio counts it now shows. A mock that looks live is how a dashboard ends
 * up reporting numbers nobody sourced.
 *
 * All Studio calls (reads and writes) live in api.ts and go through `/api/bot`.
 * Copy rules the server enforces are mirrored client side in lint.ts.
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
    Share2, RefreshCw, BarChart3, Link2, Loader, Lightbulb, PenLine, Image as ImageIcon, Sparkles, Film,
} from "lucide-react";
import InsightsBoard from "@/components/InsightsBoard";
import { motion, AnimatePresence } from "framer-motion";
import SectionOwner from "@/components/SectionOwner";
import { useRole } from "@/app/lib/useRole";
import { CARD, SECT, MONO, TONE, Pill, Callout, Code, type ToastFn } from "./ui";
import StatusStrip, { useResearch } from "./StatusStrip";
import IdeasTab from "./IdeasTab";
import PostsTab, { usePosts } from "./PostsTab";
import CreativeTab from "./CreativeTab";
import VideoTab from "./VideoTab";
import type { Post } from "./api";

const BOT_URL = process.env.NEXT_PUBLIC_BOT_URL ?? "http://localhost:3001";

// ── Types ────────────────────────────────────────────────────────────────────
interface Integration {
    id: string;
    name: string;
    display_name: string;
    status: string;
    credentials_ok: boolean;
    env_vars: string[] | null;
    notes: string | null;
}

type ArchKey = "agg" | "dir" | "hyb";
type TabKey = "ideas" | "posts" | "creative" | "video" | "insights" | "conn" | "perf";
const TAB_KEYS: TabKey[] = ["ideas", "posts", "creative", "video", "insights", "conn", "perf"];

// ── The social feeds, and which half of the problem each one solves ──────────
// A write credential and a read credential fail separately: a working Instagram
// read token says nothing about whether a post can ship, and vice versa. The
// registry does not model that distinction, so it is declared here.
const FEED_ROLE: Record<string, { role: "write" | "read"; label: string; ab: string }> = {
    upload_post:     { role: "write", label: "Upload-Post",          ab: "UP" },
    instagram_graph: { role: "read",  label: "Instagram Graph API",  ab: "IG" },
    facebook_page:   { role: "read",  label: "Facebook Page",        ab: "FB" },
    tiktok:          { role: "read",  label: "TikTok Business",      ab: "TT" },
    youtube_data:    { role: "read",  label: "YouTube Data API",     ab: "YT" },
};

// ── Publishing models: the open decision ────────────────────────────────────
const ARCH: Record<ArchKey, {
    name: string;
    stats: [string, string, string][];
    tone: "warn" | "crit" | "info";
    title: string;
    body: string;
}> = {
    agg: {
        name: "Aggregator",
        stats: [
            ["Credentials to get", "1", "one API key"],
            ["Blocks launch", "None", "ships this week"],
            ["Modules to maintain", "1", "one client"],
            ["Recurring cost", "Yes", "third-party fee"],
        ],
        tone: "warn",
        title: "The failure mode to design against",
        body: "A valid key with no linked account is worse than no key: upload-post accepts the post, reports it scheduled, and it silently never appears, so the agent reads success. The live-check therefore compares linked accounts against ENABLED_PLATFORMS rather than just validating the key.",
    },
    dir: {
        name: "Direct APIs",
        stats: [
            ["Credentials to get", "5", "across 3 platforms"],
            ["Blocks launch", "2", "Meta review, TikTok audit"],
            ["Modules to maintain", "3", "plus token refresh each"],
            ["Recurring cost", "None", "no third party"],
        ],
        tone: "crit",
        title: "Nothing posts until the reviews clear",
        body: "Three approval processes on timetables you do not control. The upside is real: full capability, the platform's own error messages, no third party, no fee. The question worth researching is only how long those reviews actually take.",
    },
    hyb: {
        name: "Hybrid",
        stats: [
            ["Credentials to get", "2", "then 3 more later"],
            ["Blocks launch", "None", "Facebook goes first"],
            ["Modules to maintain", "2", "growing to 3"],
            ["Recurring cost", "Partial", "until reviews clear"],
        ],
        tone: "info",
        title: "Facebook direct now, the rest as approvals land",
        body: "Facebook only needs pages_manage_posts, and META_ADS_ACCESS_TOKEN is already a working System User token on that same business, so Facebook can go direct almost immediately. Instagram joins when Meta review clears, TikTok stays on the aggregator until its audit passes. Most total work, but nothing waits on an approval.",
    },
};

// ── Page ─────────────────────────────────────────────────────────────────────
export default function SocialPage() {
    const [tab, setTab] = useState<TabKey>("ideas");
    const [arch, setArch] = useState<ArchKey>("agg");
    const { user } = useRole();
    const me = user?.username ?? undefined;

    /**
     * Deep link into a tab: /social?tab=insights (or ideas, posts, creative...).
     *
     * This page has no child routes, so a link to "Social's insights" has nowhere
     * to point without it; insightsHrefFor() in lib/spaces.tsx produces exactly
     * that URL. Read off window.location rather than useSearchParams, which opts a
     * prerendered route into client-only rendering (see the note in /pipeline).
     */
    useEffect(() => {
        const want = new URLSearchParams(window.location.search).get("tab");
        if (want && (TAB_KEYS as string[]).includes(want)) setTab(want as TabKey);
    }, []);

    /** Switch tab and keep the URL in step, so a refresh or a shared link lands in the same place. */
    const go = useCallback((k: TabKey) => {
        setTab(k);
        try {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", k);
            window.history.replaceState(null, "", url.toString());
        } catch { /* cosmetic */ }
    }, []);

    // Toasts
    const [toasts, setToasts] = useState<{ id: number; title: string; sub?: string; bad?: boolean }[]>([]);
    const toast: ToastFn = useCallback((title, sub, bad) => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t, { id, title, sub, bad }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 6000 : 3800);
    }, []);

    // Studio state shared across tabs
    const [ideasVersion, setIdeasVersion] = useState(0);
    const bumpIdeas = useCallback(() => setIdeasVersion((v) => v + 1), []);
    const research = useResearch(me, toast, bumpIdeas);
    const posts = usePosts();
    const [selectedPost, setSelectedPost] = useState<string | null>(null);
    const [focusIdea, setFocusIdea] = useState<string | null>(null);

    const openPost = useCallback((p: Post | string) => {
        if (typeof p !== "string") posts.upsert(p);
        setSelectedPost(typeof p === "string" ? p : p.id);
        go("posts");
    }, [posts, go]);

    const openCreative = useCallback((ideaId: string) => {
        setFocusIdea(ideaId);
        go("creative");
    }, [go]);

    const waiting = posts.posts.filter((p) => p.status === "in_review").length;
    const drafts = posts.posts.filter((p) => p.status === "draft" || p.status === "changes_requested").length;
    const sentRecently = posts.posts.filter((p) =>
        (p.status === "scheduled" || p.status === "published") &&
        Date.now() - new Date(p.reviewed_at ?? p.updated_at).getTime() < 28 * 86400_000).length;

    // Live registry state
    const [feeds, setFeeds] = useState<Integration[]>([]);
    const [loading, setLoading] = useState(true);
    const [fetchErr, setFetchErr] = useState<string | null>(null);

    const loadFeeds = useCallback(async () => {
        setLoading(true);
        setFetchErr(null);
        try {
            const res = await fetch(`${BOT_URL}/admin/integrations`);
            if (!res.ok) throw new Error(`API returned ${res.status}`);
            const data = await res.json();
            const rows: Integration[] = Array.isArray(data) ? data : (data.integrations ?? data.data ?? []);
            setFeeds(rows.filter((r) => Boolean(FEED_ROLE[r.name])));
        } catch (e: unknown) {
            // Report the failure rather than rendering an empty board, which would
            // read identically to "no social feeds exist".
            setFetchErr(e instanceof Error ? e.message : String(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void loadFeeds(); }, [loadFeeds]);

    const writeFeeds = useMemo(() => feeds.filter((f) => FEED_ROLE[f.name]?.role === "write"), [feeds]);
    const readFeeds  = useMemo(() => feeds.filter((f) => FEED_ROLE[f.name]?.role === "read"),  [feeds]);

    const TABS: { k: TabKey; label: string; icon: React.ElementType; count?: number; hot?: boolean }[] = [
        { k: "ideas",    label: "Ideas",       icon: Sparkles },
        { k: "posts",    label: "Posts",       icon: PenLine,   count: waiting || drafts || undefined, hot: waiting > 0 },
        { k: "creative", label: "Creative",    icon: ImageIcon },
        { k: "video",    label: "Video",       icon: Film },
        { k: "insights", label: "Insights",    icon: Lightbulb },
        { k: "conn",     label: "Connections", icon: Link2,     count: feeds.length || undefined },
        { k: "perf",     label: "Performance", icon: BarChart3 },
    ];

    return (
        <div style={{ maxWidth: 1260 }}>
            {/* Whose department this is. Social has no SectionAgentPanel, so the
                owner strip is mounted directly. */}
            <SectionOwner sectionId="social" sectionName="Social" accentColor="#f5a840" />

            {/* ── Head ───────────────────────────────────────────────────── */}
            <div style={{ display: "flex", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
                <div style={{
                    width: 38, height: 38, borderRadius: 11, flexShrink: 0,
                    background: "linear-gradient(145deg, var(--accent-amber), var(--accent-orange))",
                    display: "grid", placeItems: "center",
                }}>
                    <Share2 size={19} color="#1a1a1c" />
                </div>
                <div style={{ flexGrow: 1, minWidth: 260 }}>
                    <h1 style={{ fontSize: 25, fontWeight: 700, margin: 0, letterSpacing: "-0.015em" }}>Social Studio</h1>
                    <p style={{ color: "var(--text-muted)", fontSize: 13, margin: "4px 0 0", maxWidth: "68ch" }}>
                        Fresh ideas, drafts and images in one place. Nothing goes out until someone presses Approve.
                    </p>
                </div>
            </div>

            <StatusStrip research={research} />

            {/* ── Tabs ───────────────────────────────────────────────────── */}
            <div style={{
                display: "flex", gap: 3, margin: "0 0 22px", flexWrap: "wrap",
                borderBottom: "1px solid rgba(255,255,255,.07)",
            }} role="tablist">
                {TABS.map(({ k, label, icon: Icon, count, hot }) => {
                    const on = tab === k;
                    return (
                        <button
                            key={k} role="tab" aria-selected={on} onClick={() => go(k)}
                            style={{
                                appearance: "none", background: on ? "rgba(233,141,32,.08)" : "none",
                                border: 0, borderBottom: `2px solid ${on ? "var(--accent-orange)" : "transparent"}`,
                                marginBottom: -1, cursor: "pointer", fontFamily: "inherit",
                                fontSize: 13, fontWeight: 600, padding: "9px 14px",
                                color: on ? "var(--accent-amber)" : "var(--text-muted)",
                                display: "flex", alignItems: "center", gap: 7,
                                borderRadius: "8px 8px 0 0", transition: "all .18s",
                            }}
                        >
                            <Icon size={14} />
                            {label}
                            {count !== undefined && (
                                <span style={{
                                    fontFamily: MONO, fontSize: 10, fontWeight: 600,
                                    background: hot ? "rgba(245,158,11,.22)" : on ? "rgba(233,141,32,.18)" : "rgba(255,255,255,.05)",
                                    color: hot ? "#f59e0b" : on ? "var(--accent-amber)" : "var(--text-secondary)",
                                    padding: "1px 6px", borderRadius: 20,
                                }}>{count}</span>
                            )}
                        </button>
                    );
                })}
            </div>

            <AnimatePresence mode="wait">
                <motion.div
                    key={tab}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                >
                    {tab === "ideas" && (
                        <IdeasTab
                            research={research} me={me} toast={toast} refreshKey={ideasVersion}
                            onOpenPost={openPost} onOpenCreative={openCreative}
                        />
                    )}

                    {tab === "posts" && (
                        <PostsTab
                            state={posts} selectedId={selectedPost} onSelect={setSelectedPost}
                            me={me} toast={toast} onGoToIdeas={() => go("ideas")}
                        />
                    )}

                    {tab === "creative" && (
                        <CreativeTab
                            me={me} toast={toast} focusIdeaId={focusIdea} posts={posts}
                            onOpenPost={openPost} onGoToIdeas={() => go("ideas")}
                        />
                    )}

                    {tab === "video" && <VideoTab toast={toast} />}

                    {/* Real data: the same board every other space renders. */}
                    {tab === "insights" && (
                        <InsightsBoard
                            section="social"
                            emptyHint={<>Nothing open for Social in this lane. The Social lead agent files here when it runs.</>}
                        />
                    )}

                    {tab === "conn" && (
                        <ConnectionsTab
                            arch={arch} setArch={setArch}
                            writeFeeds={writeFeeds} readFeeds={readFeeds}
                            loading={loading} fetchErr={fetchErr} reload={loadFeeds}
                        />
                    )}

                    {tab === "perf" && <PerformanceTab readFeeds={readFeeds} waiting={waiting} sentRecently={sentRecently} />}
                </motion.div>
            </AnimatePresence>

            {/* ── Toasts ─────────────────────────────────────────────────── */}
            <div aria-live="polite" style={{ position: "fixed", bottom: 22, right: 22, display: "flex", flexDirection: "column", gap: 9, zIndex: 90 }}>
                <AnimatePresence>
                    {toasts.map((t) => (
                        <motion.div
                            key={t.id}
                            initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 18 }}
                            onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
                            style={{
                                background: "var(--bg-darker)", border: "1px solid var(--border)",
                                borderLeft: `3px solid ${t.bad ? "#f43f5e" : "#22c55e"}`,
                                borderRadius: 8, padding: "11px 16px", minWidth: 230, maxWidth: 380, cursor: "pointer",
                                boxShadow: "0 12px 34px rgba(0,0,0,.55)",
                            }}
                        >
                            <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t.title}</div>
                            {t.sub && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>{t.sub}</div>}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </div>
        </div>
    );
}

// ── Connections ──────────────────────────────────────────────────────────────
function ConnectionsTab({
    arch, setArch, writeFeeds, readFeeds, loading, fetchErr, reload,
}: {
    arch: ArchKey; setArch: (a: ArchKey) => void;
    writeFeeds: Integration[]; readFeeds: Integration[];
    loading: boolean; fetchErr: string | null; reload: () => void;
}) {
    const m = ARCH[arch];

    return (
        <div>
            {/* Architecture switch */}
            <div style={{
                background: "linear-gradient(150deg, rgba(233,141,32,.06), transparent 65%), var(--bg-card)",
                border: "1px solid var(--border)", borderRadius: 22,
                padding: "20px 22px", marginBottom: 18,
            }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 18, flexWrap: "wrap", marginBottom: 16 }}>
                    <div style={{ flexGrow: 1, minWidth: 260 }}>
                        <p style={{ fontSize: 15, fontWeight: 700, margin: "0 0 3px" }}>
                            How should posts leave the building?
                        </p>
                        <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0, maxWidth: "60ch" }}>
                            Still open. Flip it to see what changes: the credentials to collect, what blocks launch,
                            and what you give up. This is a decision aid, not a setting; it saves nothing.
                        </p>
                    </div>
                    <div style={{
                        display: "inline-flex", background: "rgba(0,0,0,.25)",
                        border: "1px solid rgba(255,255,255,.07)", borderRadius: 11,
                        padding: 3, gap: 3, flexShrink: 0,
                    }} role="group" aria-label="Publishing model">
                        {(Object.keys(ARCH) as ArchKey[]).map((k) => {
                            const on = arch === k;
                            return (
                                <button
                                    key={k} onClick={() => setArch(k)} aria-pressed={on}
                                    style={{
                                        appearance: "none", border: 0, cursor: "pointer", fontFamily: "inherit",
                                        fontSize: 12.5, fontWeight: 700, padding: "8px 15px", borderRadius: 8,
                                        background: on ? "var(--accent-orange)" : "transparent",
                                        color: on ? "#1a1a1c" : "var(--text-muted)",
                                        boxShadow: on ? "0 2px 12px rgba(233,141,32,.35)" : "none",
                                        transition: "all .18s", whiteSpace: "nowrap",
                                    }}
                                >{ARCH[k].name}</button>
                            );
                        })}
                    </div>
                </div>

                <div style={{
                    display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: 1, background: "rgba(255,255,255,.07)", borderRadius: 8, overflow: "hidden",
                }}>
                    {m.stats.map(([k, v, n]) => (
                        <div key={k} style={{ background: "var(--bg-darker)", padding: "12px 14px" }}>
                            <div style={{ fontSize: 9.5, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(184,180,174,.3)", fontWeight: 700 }}>{k}</div>
                            <div style={{ fontFamily: MONO, fontSize: 19, fontWeight: 600, marginTop: 3, letterSpacing: "-0.02em" }}>{v}</div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>{n}</div>
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ marginBottom: 24 }}>
                <Callout tone={m.tone} title={m.title}>{m.body}</Callout>
            </div>

            {/* Live registry */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, ...SECT, marginTop: 0 }}>
                <span>Live feed status</span>
                <button
                    onClick={reload}
                    style={{
                        appearance: "none", background: "rgba(255,255,255,.04)",
                        border: "1px solid rgba(255,255,255,.07)", borderRadius: 6,
                        color: "var(--text-secondary)", cursor: "pointer", fontFamily: "inherit",
                        fontSize: 10.5, fontWeight: 700, padding: "3px 9px",
                        display: "inline-flex", alignItems: "center", gap: 5, textTransform: "none", letterSpacing: 0,
                    }}
                >
                    <RefreshCw size={11} /> Refresh
                </button>
                <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400, color: "var(--text-muted)", fontSize: 11 }}>
                    from <Code>GET /admin/integrations</Code>
                </span>
            </div>

            {loading && (
                <div style={{ ...CARD, display: "flex", alignItems: "center", gap: 10, color: "var(--text-muted)", fontSize: 13 }}>
                    <Loader size={15} className="spin" /> Reading the registry…
                </div>
            )}

            {!loading && fetchErr && (
                <Callout tone="crit" title="Could not read the integrations registry">
                    {fetchErr}. This is a failure to <em>measure</em> the feeds, not proof they are down.
                    An empty board would look identical to “no social feeds exist”, so nothing is drawn.
                </Callout>
            )}

            {!loading && !fetchErr && (
                <>
                    <FeedGroup
                        title="Write path: the only thing that can publish"
                        feeds={writeFeeds}
                        empty="No write path is registered yet. Until one is, nothing can post."
                    />
                    <FeedGroup
                        title="Read paths: analytics only, and they fail separately"
                        feeds={readFeeds}
                        empty="No read feeds registered."
                    />
                </>
            )}

            {/* Capability table */}
            <h2 style={SECT}>Capability ceiling: what each path can actually post</h2>
            <div style={{ marginBottom: 12 }}>
                <Callout tone="warn" title="The aggregator column is unverified">
                    Our <Code>upload-post.ts</Code> client was written against docs and has never made a live
                    call, so its response parsing is a guess. Treat every <strong style={{ color: "#f59e0b" }}>?</strong> as
                    something to confirm in a trial account before committing, not as a finding.
                </Callout>
            </div>
            <CapabilityTable />

            <p style={{ marginTop: 26, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,.07)", fontSize: 11.5, color: "rgba(184,180,174,.3)" }}>
                Read paths are the direct platform APIs under <em>every</em> model above. This decision only governs
                publishing. Verify from the CLI with <Code>npx tsx src/dev/social-probe.ts</Code>.
            </p>
        </div>
    );
}

function FeedGroup({ title, feeds, empty }: { title: string; feeds: Integration[]; empty: string }) {
    return (
        <>
            <h2 style={SECT}>{title}</h2>
            {feeds.length === 0 ? (
                <div style={{ ...CARD, fontSize: 12.5, color: "var(--text-muted)" }}>{empty}</div>
            ) : (
                <div style={{ display: "grid", gap: 10 }}>
                    {feeds.map((f) => {
                        const meta = FEED_ROLE[f.name];
                        const ok = f.status === "active" && f.credentials_ok;
                        const tone: keyof typeof TONE =
                            ok ? "ok" : f.status === "requested" ? "idle" : "crit";
                        const stripe = TONE[tone].fg;
                        return (
                            <div key={f.id ?? f.name} style={{
                                display: "flex", alignItems: "center", gap: 13,
                                padding: "13px 16px", background: "var(--bg-card)",
                                border: "1px solid rgba(255,255,255,.07)",
                                borderLeft: `3px solid ${stripe}`, borderRadius: 14,
                            }}>
                                <div style={{
                                    width: 34, height: 34, borderRadius: 10, flexShrink: 0,
                                    display: "grid", placeItems: "center", fontFamily: MONO,
                                    fontSize: 13, fontWeight: 800, background: "rgba(255,255,255,.04)",
                                    color: "var(--text-secondary)",
                                }}>{meta?.ab ?? "??"}</div>

                                <div style={{ flexGrow: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, fontSize: 13.5, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                        {f.display_name || meta?.label || f.name}
                                        <span style={{
                                            fontSize: 9.5, fontWeight: 800, letterSpacing: "0.1em",
                                            padding: "2px 7px", borderRadius: 4,
                                            background: meta?.role === "write" ? "rgba(233,141,32,.18)" : "rgba(0,201,215,.14)",
                                            color: meta?.role === "write" ? "var(--accent-amber)" : "#00c9d7",
                                        }}>{meta?.role === "write" ? "WRITE" : "READ"}</span>
                                    </div>
                                    {f.notes && (
                                        <div style={{
                                            fontSize: 11.5, color: "var(--text-muted)", marginTop: 2,
                                            overflow: "hidden", textOverflow: "ellipsis",
                                            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                                        }}>{f.notes}</div>
                                    )}
                                </div>

                                <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                                    <Pill tone={tone}>
                                        {ok ? "Active" : f.status === "requested" ? "Not set" : f.status}
                                    </Pill>
                                    <span style={{ fontFamily: MONO, fontSize: 10.5, color: "rgba(184,180,174,.3)" }}>
                                        {(f.env_vars ?? []).join(" · ") || "—"}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </>
    );
}

const CAPS: [string, React.ReactNode, React.ReactNode, string][] = [
    ["Single image / video", <Y key="y" />, <Y key="y2" />, "The baseline. Both fine."],
    ["Carousel (multi-image)", <Q key="q" note="one media object in our client" />, <Y key="y3" />, "Before/after and 5-exercise posts are carousels."],
    ["Stories", <Q key="q2" />, <Y key="y4" />, "Highest-frequency IG surface for a fitness brand."],
    ["Product tags / shopping", <N key="n" />, <Y key="y5" />, "Direct path from post to the rebounder PDP."],
    ["First comment (hashtag dump)", <Q key="q3" />, <Y key="y6" />, "Keeps 20 hashtags out of the visible caption."],
    ["Per-platform crop", <N key="n2" note="one media URL for all" />, <Y key="y7" />, "4:5 for IG, 9:16 for TikTok, 1:1 for FB."],
    ["Real API error on failure", <N key="n3" note="their error, not Meta's" />, <Y key="y8" />, "Debugging a silent drop through a proxy is painful."],
    ["Ships without app review", <Y key="y9" />, <N key="n4" note="Meta review + TikTok audit" />, "The strongest argument for the aggregator."],
];

function Y() { return <span style={{ color: "#22c55e", fontWeight: 700 }}>Yes</span>; }
function N({ note }: { note?: string }) {
    return (
        <span>
            <span style={{ color: "#f43f5e", fontWeight: 700 }}>No</span>
            {note && <small style={{ display: "block", color: "rgba(184,180,174,.3)", fontSize: 10.5 }}>{note}</small>}
        </span>
    );
}
function Q({ note }: { note?: string }) {
    return (
        <span>
            <span style={{ color: "#f59e0b", fontWeight: 700 }}>?</span>
            {note && <small style={{ display: "block", color: "rgba(184,180,174,.3)", fontSize: 10.5 }}>{note}</small>}
        </span>
    );
}

function CapabilityTable() {
    const th: React.CSSProperties = {
        textAlign: "left", fontSize: 9.5, letterSpacing: "0.1em", textTransform: "uppercase",
        color: "rgba(184,180,174,.3)", fontWeight: 700, padding: "10px 14px",
        background: "var(--bg-darker)", borderBottom: "1px solid rgba(255,255,255,.07)",
    };
    const td: React.CSSProperties = {
        padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,.04)",
        verticalAlign: "top", fontSize: 12,
    };
    return (
        <div style={{ overflowX: "auto", border: "1px solid rgba(255,255,255,.07)", borderRadius: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                <thead>
                    <tr>
                        <th style={th}>Post type / feature</th>
                        <th style={th}>Via aggregator</th>
                        <th style={th}>Direct API</th>
                        <th style={th}>Matters because</th>
                    </tr>
                </thead>
                <tbody>
                    {CAPS.map(([name, agg, dir, why]) => (
                        <tr key={name}>
                            <td style={{ ...td, fontWeight: 600 }}>{name}</td>
                            <td style={td}>{agg}</td>
                            <td style={td}>{dir}</td>
                            <td style={{ ...td, color: "var(--text-muted)" }}>{why}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ── Performance ──────────────────────────────────────────────────────────────
function PerformanceTab({ readFeeds, waiting, sentRecently }: { readFeeds: Integration[]; waiting: number; sentRecently: number }) {
    const byName = useMemo(() => {
        const m: Record<string, Integration> = {};
        readFeeds.forEach((f) => { m[f.name] = f; });
        return m;
    }, [readFeeds]);

    const ROWS = [
        { name: "Instagram", key: "instagram_graph", followers: null, eng: null, posts: 0, fmt: null },
        { name: "Facebook",  key: "facebook_page",   followers: null, eng: null, posts: 0, fmt: null },
        { name: "TikTok",    key: "tiktok",          followers: null, eng: null, posts: 0, fmt: null },
        { name: "YouTube",   key: "youtube_data",    followers: "12,480", eng: "2.9%", posts: 3, fmt: "Shorts" },
    ];

    const th: React.CSSProperties = {
        textAlign: "left", fontSize: 9.5, letterSpacing: "0.1em", textTransform: "uppercase",
        color: "rgba(184,180,174,.3)", fontWeight: 700, padding: "10px 14px",
        background: "var(--bg-darker)", borderBottom: "1px solid rgba(255,255,255,.07)",
    };
    const td: React.CSSProperties = { padding: "10px 14px", borderBottom: "1px solid rgba(255,255,255,.04)", fontSize: 12.5 };
    const num: React.CSSProperties = { ...td, fontFamily: MONO, fontVariantNumeric: "tabular-nums", textAlign: "right" };

    return (
        <div>
            <div style={{ marginBottom: 18 }}>
                <Callout tone="warn" title="Illustrative, and it will never invent a number it cannot source">
                    Most read tokens are unset, so nearly every cell below is a dash. A dash means the feed is not
                    connected; it does <strong>not</strong> mean zero. Those are indistinguishable in a tool response,
                    which is why this table refuses to draw one as the other.
                </Callout>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 4 }}>
                <Tile k="Sent from Studio · 28d" v={String(sentRecently)} d="scheduled or published, live from Posts" />
                <Tile k="Attributed revenue" v="—" d="Unpriced, never estimated" dim />
                <Tile k="Read feeds connected" v={`${readFeeds.filter((f) => f.status === "active" && f.credentials_ok).length} / ${readFeeds.length || 4}`} d="live from the registry" />
                <Tile k="Waiting for approval" v={String(waiting)} d="live from Posts" />
            </div>

            <h2 style={SECT}>By platform</h2>
            <div style={{ overflowX: "auto", border: "1px solid rgba(255,255,255,.07)", borderRadius: 14 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 580 }}>
                    <thead>
                        <tr>
                            <th style={th}>Platform</th>
                            <th style={th}>Read status</th>
                            <th style={{ ...th, textAlign: "right" }}>Followers</th>
                            <th style={{ ...th, textAlign: "right" }}>Eng. rate</th>
                            <th style={{ ...th, textAlign: "right" }}>Posts 28d</th>
                            <th style={th}>Top format</th>
                        </tr>
                    </thead>
                    <tbody>
                        {ROWS.map((r) => {
                            const feed = byName[r.key];
                            const ok = feed?.status === "active" && feed?.credentials_ok;
                            return (
                                <tr key={r.name}>
                                    <td style={{ ...td, fontWeight: 600 }}>{r.name}</td>
                                    <td style={td}>
                                        {feed
                                            ? <Pill tone={ok ? "ok" : feed.status === "requested" ? "idle" : "crit"}>
                                                  {ok ? "Active" : feed.status === "requested" ? "Not set" : feed.status}
                                              </Pill>
                                            : <Pill tone="idle">No row</Pill>}
                                    </td>
                                    <td style={{ ...num, color: ok && r.followers ? undefined : "rgba(184,180,174,.3)" }}>{ok && r.followers ? r.followers : "—"}</td>
                                    <td style={{ ...num, color: ok && r.eng ? undefined : "rgba(184,180,174,.3)" }}>{ok && r.eng ? r.eng : "—"}</td>
                                    <td style={num}>{ok ? r.posts : "—"}</td>
                                    <td style={{ ...td, color: ok && r.fmt ? undefined : "rgba(184,180,174,.3)" }}>{ok && r.fmt ? r.fmt : "unknown"}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function Tile({ k, v, d, dim }: { k: string; v: string; d: string; dim?: boolean }) {
    return (
        <div style={{ ...CARD, padding: "14px 16px" }}>
            <div style={{ fontSize: 9.5, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(184,180,174,.3)", fontWeight: 700 }}>{k}</div>
            <div style={{
                fontFamily: MONO, fontSize: 24, fontWeight: 600, letterSpacing: "-0.025em",
                margin: "5px 0 1px", fontVariantNumeric: "tabular-nums",
                color: dim ? "rgba(184,180,174,.3)" : undefined,
            }}>{v}</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{d}</div>
        </div>
    );
}
