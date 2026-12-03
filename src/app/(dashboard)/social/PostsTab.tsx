"use client";

/**
 * Posts: drafts written from an idea, edited by a person, sent for approval,
 * approved (which schedules it on the platforms through Upload-Post) or sent
 * back with a reason.
 *
 * ## Approving is the real publish step
 *
 * Approve calls the existing `/admin/tasks/:id/approve` through the session
 * proxy, which stamps who approved from the signed session. On a small team the
 * person who submitted may also approve, so the button always confirms first
 * with the platforms and the time, in plain words.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    PenLine, Send, Undo2, Trash2, Save, Wand2, Check, X, Image as ImageIcon, Heart, Loader,
    CalendarClock, AlertTriangle, RefreshCw, CheckCircle2, XCircle, Clock, Plus, ShieldCheck, Inbox, Crop,
} from "lucide-react";
import * as api from "./api";
import { lintCopy, composedText } from "./lint";
import { describeSize, instagramShapeHint } from "./aspect";
import {
    Btn, CARD, Callout, Chip, Empty, INPUT, LABEL, Loading, MONO, Modal, Pill, SECT, TONE,
    PLATFORMS, fmtDateTime, fromLocalInput, platformLabel, relTime, toLocalInput, useVisibleInterval,
    type Tone, type ToastFn,
} from "./ui";

// ── Shared posts state (lifted to the page for the tab badge and Creative) ──

export interface PostsState {
    posts: api.Post[];
    loading: boolean;
    error: string | null;
    reload: () => Promise<void>;
    upsert: (p: api.Post) => void;
    remove: (id: string) => void;
}

export function usePosts(): PostsState {
    const [posts, setPosts] = useState<api.Post[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const reload = useCallback(async () => {
        try {
            const { posts } = await api.getPosts({ limit: 100 });
            setPosts(posts ?? []);
            setError(null);
        } catch (e) {
            setError(api.errMsg(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void reload(); }, [reload]);

    const upsert = useCallback((p: api.Post) => {
        setPosts((list) => {
            const i = list.findIndex((x) => x.id === p.id);
            if (i === -1) return [p, ...list];
            const next = [...list];
            // Keep joined fields the write response may not carry.
            next[i] = { ...list[i], ...p, idea_title: p.idea_title ?? list[i].idea_title };
            return next;
        });
    }, []);

    const remove = useCallback((id: string) => setPosts((list) => list.filter((p) => p.id !== id)), []);

    return { posts, loading, error, reload, upsert, remove };
}

// ── Sections ────────────────────────────────────────────────────────────────

const SECTIONS: { key: string; label: string; statuses: api.PostStatus[]; tone: Tone }[] = [
    { key: "drafts",  label: "Drafts",                 statuses: ["draft"],               tone: "idle" },
    { key: "review",  label: "Waiting for approval",   statuses: ["in_review"],           tone: "warn" },
    { key: "back",    label: "Sent back",              statuses: ["changes_requested"],   tone: "crit" },
    { key: "live",    label: "Scheduled & published",  statuses: ["scheduled", "published"], tone: "ok" },
    { key: "failed",  label: "Failed",                 statuses: ["failed"],              tone: "crit" },
];

const STATUS_LABEL: Record<api.PostStatus, string> = {
    draft: "Draft", in_review: "Waiting for approval", changes_requested: "Sent back",
    scheduled: "Scheduled", published: "Published", failed: "Failed",
};
const STATUS_TONE: Record<api.PostStatus, Tone> = {
    draft: "idle", in_review: "warn", changes_requested: "crit", scheduled: "info", published: "ok", failed: "crit",
};

export default function PostsTab({
    state, selectedId, onSelect, me, toast, onGoToIdeas,
}: {
    state: PostsState;
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    me: string | undefined;
    toast: ToastFn;
    onGoToIdeas: () => void;
}) {
    const { posts, loading, error, reload, upsert, remove } = state;
    const selected = posts.find((p) => p.id === selectedId) ?? null;

    // Pick something sensible to show when nothing is chosen yet.
    useEffect(() => {
        if (selectedId || loading || !posts.length) return;
        const first = SECTIONS.flatMap((s) => posts.filter((p) => s.statuses.includes(p.status)))[0];
        if (first) onSelect(first.id);
    }, [selectedId, loading, posts, onSelect]);

    if (loading) return <Loading>Loading posts</Loading>;
    if (error) {
        return (
            <Callout tone="crit" title="Couldn't load posts" action={<Btn small icon={RefreshCw} onClick={() => void reload()}>Try again</Btn>}>
                {error}
            </Callout>
        );
    }
    if (!posts.length) {
        return (
            <Empty icon={PenLine} title="No posts yet" action={<Btn kind="primary" icon={PenLine} onClick={onGoToIdeas}>Pick an idea</Btn>}>
                Posts start from an idea. Open Ideas, choose one you like, and press Draft post. A first draft is written for you to edit.
            </Empty>
        );
    }

    return (
        <div className="social-posts" style={{ display: "grid", gridTemplateColumns: "320px minmax(0,1fr)", gap: 18, alignItems: "start" }}>
            {/* List */}
            <div style={{ display: "grid", gap: 4 }}>
                {SECTIONS.map((s) => {
                    const rows = posts.filter((p) => s.statuses.includes(p.status));
                    if (!rows.length && (s.key === "failed" || s.key === "back")) return null;
                    return (
                        <div key={s.key}>
                            <h2 style={{ ...SECT, margin: "10px 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
                                {s.label}
                                <span style={{ fontFamily: MONO, fontSize: 10, color: rows.length ? TONE[s.tone].fg : undefined }}>{rows.length}</span>
                            </h2>
                            {rows.length === 0 ? (
                                <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "2px 2px 8px" }}>
                                    {s.key === "drafts" ? "No drafts." : s.key === "review" ? "Nothing waiting." : "Nothing yet."}
                                </div>
                            ) : (
                                <div style={{ display: "grid", gap: 6 }}>
                                    {rows.map((p) => (
                                        <PostRow key={p.id} post={p} on={p.id === selectedId} onClick={() => onSelect(p.id)} />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Detail */}
            <div style={{ minWidth: 0 }}>
                <AnimatePresence mode="wait">
                    <motion.div key={selected?.id ?? "none"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                        {!selected ? (
                            <Empty icon={Inbox} title="Choose a post">Pick a post on the left to edit or review it.</Empty>
                        ) : selected.status === "draft" || selected.status === "changes_requested" ? (
                            <DraftEditor key={selected.id} post={selected} me={me} toast={toast} onChange={upsert}
                                onDeleted={() => { remove(selected.id); onSelect(null); }} />
                        ) : selected.status === "in_review" ? (
                            <ReviewPanel key={selected.id} post={selected} toast={toast} onChange={upsert} />
                        ) : (
                            <ResultPanel key={selected.id} post={selected} me={me} toast={toast} onChange={upsert} onSelect={onSelect} />
                        )}
                    </motion.div>
                </AnimatePresence>
            </div>

            <style>{`
                @media (max-width: 1000px) { .social-posts { grid-template-columns: 1fr !important; } }
                @media (max-width: 1180px) { .social-editor { grid-template-columns: 1fr !important; } }
            `}</style>
        </div>
    );
}

function PostRow({ post, on, onClick }: { post: api.Post; on: boolean; onClick: () => void }) {
    const img = api.postImage(post);
    const when = post.status === "scheduled" || post.status === "published"
        ? (post.schedule_at ? fmtDateTime(post.schedule_at) : relTime(post.reviewed_at ?? post.updated_at))
        : relTime(post.updated_at);
    return (
        <button onClick={onClick} style={{
            appearance: "none", textAlign: "left", cursor: "pointer", fontFamily: "inherit", width: "100%",
            display: "flex", gap: 10, alignItems: "center", padding: "9px 10px", borderRadius: 11,
            background: on ? "rgba(233,141,32,.1)" : "var(--bg-card)",
            border: `1px solid ${on ? "rgba(233,141,32,.45)" : "rgba(255,255,255,.07)"}`,
            color: "var(--text-primary)", transition: "background .15s, border-color .15s",
        }}>
            <Thumb url={img} size={40} />
            <div style={{ minWidth: 0, flexGrow: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {post.idea_title || post.caption.slice(0, 60) || "Untitled draft"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                    <span style={{ fontFamily: MONO, fontSize: 10 }}>
                        {post.platforms.map((p) => PLATFORMS.find((x) => x.id === p)?.ab ?? p).join(" ") || "No platform"}
                    </span>
                    <span>·</span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{when}</span>
                </div>
            </div>
        </button>
    );
}

function Thumb({ url, size }: { url: string | null; size: number }) {
    return url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: 8, objectFit: "cover", flexShrink: 0, border: "1px solid rgba(255,255,255,.08)" }} />
    ) : (
        <div style={{
            width: size, height: size, borderRadius: 8, flexShrink: 0, display: "grid", placeItems: "center",
            border: "1px dashed rgba(255,255,255,.12)", color: "rgba(184,180,174,.4)",
        }}><ImageIcon size={Math.round(size / 2.6)} /></div>
    );
}

// ── Draft editor ────────────────────────────────────────────────────────────

interface Form {
    caption: string;
    hashtags: string[];
    platforms: string[];
    alt_text: string;
    first_comment: string;
    schedule_at: string | null;
    creative_id: string | null;
    image_url: string | null;
}

const formOf = (p: api.Post): Form => ({
    caption: p.caption ?? "",
    hashtags: p.hashtags ?? [],
    platforms: p.platforms ?? [],
    alt_text: p.alt_text ?? "",
    first_comment: p.first_comment ?? "",
    schedule_at: p.schedule_at,
    creative_id: p.creative_id,
    image_url: api.postImage(p),
});

/**
 * The real pixel size of an image, once it has loaded. Null until then, or when
 * it cannot load. The preview uses it for its frame and the editor for the
 * Instagram shape hint, so neither has to trust a stored label.
 */
function useImageSize(url: string | null): { width: number; height: number } | null {
    const [size, setSize] = useState<{ url: string; width: number; height: number } | null>(null);
    useEffect(() => {
        if (!url) return;
        let live = true;
        const img = new Image();
        img.onload = () => { if (live && img.naturalWidth && img.naturalHeight) setSize({ url, width: img.naturalWidth, height: img.naturalHeight }); };
        img.src = url;
        return () => { live = false; };
    }, [url]);
    return size && size.url === url ? { width: size.width, height: size.height } : null;
}

function diffForm(a: Form, b: Form): api.PostEdit {
    const out: api.PostEdit = {};
    if (a.caption !== b.caption) out.caption = b.caption;
    if (JSON.stringify(a.hashtags) !== JSON.stringify(b.hashtags)) out.hashtags = b.hashtags;
    if (JSON.stringify(a.platforms) !== JSON.stringify(b.platforms)) out.platforms = b.platforms;
    if (a.alt_text !== b.alt_text) out.alt_text = b.alt_text || null;
    if (a.first_comment !== b.first_comment) out.first_comment = b.first_comment || null;
    if (a.schedule_at !== b.schedule_at) out.schedule_at = b.schedule_at;
    // The server copies the creative's url into image_url when creative_id is set.
    if (a.creative_id !== b.creative_id) out.creative_id = b.creative_id;
    return out;
}

function DraftEditor({ post, me, toast, onChange, onDeleted }: {
    post: api.Post; me: string | undefined; toast: ToastFn;
    onChange: (p: api.Post) => void; onDeleted: () => void;
}) {
    const [base, setBase] = useState<Form>(() => formOf(post));
    const [form, setForm] = useState<Form>(() => formOf(post));
    const [saving, setSaving] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [rewriteOpen, setRewriteOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [submitErr, setSubmitErr] = useState<string | null>(null);
    const [tagDraft, setTagDraft] = useState("");
    const [cropping, setCropping] = useState(false);
    const [pickerKey, setPickerKey] = useState(0);
    const imageSize = useImageSize(form.image_url);
    const shapeHint = instagramShapeHint(form.platforms, imageSize);

    const edits = useMemo(() => diffForm(base, form), [base, form]);
    const dirty = Object.keys(edits).length > 0;

    const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

    const accept = (p: api.Post) => {
        onChange(p);
        const f = formOf(p);
        setBase(f);
        setForm(f);
    };

    const save = async (quiet = false): Promise<boolean> => {
        if (!dirty) return true;
        setSaving(true);
        try {
            const { post: fresh } = await api.updatePost(post.id, edits);
            accept(fresh);
            if (!quiet) toast("Saved");
            return true;
        } catch (e) {
            toast("Couldn't save", api.errMsg(e), true);
            return false;
        } finally {
            setSaving(false);
        }
    };

    const composed = composedText(form.caption, form.hashtags);
    const lint = useMemo(() => {
        const a = lintCopy(composed, { platforms: form.platforms });
        const b = form.first_comment ? lintCopy(form.first_comment) : { blocking: [], warnings: [] };
        return {
            blocking: [...a.blocking, ...b.blocking.map((m) => `First comment: ${m}`)],
            warnings: [...a.warnings, ...b.warnings.map((m) => `First comment: ${m}`)],
        };
    }, [composed, form.platforms, form.first_comment]);

    const cropTo45 = async () => {
        if (!form.creative_id) return;
        setCropping(true);
        try {
            const { creative } = await api.cropCreative(form.creative_id, { aspect: "4:5", created_by: me });
            setForm((f) => ({ ...f, creative_id: creative.id, image_url: creative.url }));
            setPickerKey((k) => k + 1);
            toast("Cropped to 4:5", "The cropped copy is picked for this post. Press Save to keep it.");
        } catch (e) {
            toast("Couldn't crop this image", api.errMsg(e), true);
        } finally {
            setCropping(false);
        }
    };

    const blockers: string[] = [];
    if (!form.caption.trim()) blockers.push("Write a caption.");
    if (!form.image_url || !/^https?:\/\//.test(form.image_url)) blockers.push("Pick an image.");
    if (!form.platforms.length) blockers.push("Choose at least one platform.");
    if (lint.blocking.length) blockers.push("Fix the wording marked in red.");

    const submit = async () => {
        setSubmitErr(null);
        setSubmitting(true);
        try {
            if (!(await save(true))) return;
            const { post: fresh } = await api.submitPost(post.id, me);
            onChange(fresh);
            toast("Sent for approval", "It's in Waiting for approval. Nothing posts until someone approves it.");
        } catch (e) {
            const lintBody = e instanceof api.ApiError ? (e.body?.lint as api.LintSummary | undefined) : undefined;
            const extra = lintBody?.blocking?.length ? ` ${lintBody.blocking.join(" ")}` : "";
            setSubmitErr(api.errMsg(e) + extra);
        } finally {
            setSubmitting(false);
        }
    };

    const addTag = () => {
        const tags = tagDraft.split(/[\s,]+/).map((t) => t.replace(/^#+/, "").trim()).filter(Boolean);
        if (!tags.length) return;
        set("hashtags", Array.from(new Set([...form.hashtags, ...tags])));
        setTagDraft("");
    };

    return (
        <div className="social-editor" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 16, alignItems: "start" }}>
            <div style={{ display: "grid", gap: 14 }}>
                {post.status === "changes_requested" && (
                    <Callout tone="crit" title="Sent back for changes">
                        {post.review_note ? <>&ldquo;{post.review_note}&rdquo;</> : "No reason was given."}
                        {" "}Make your edits, then send it for approval again.
                    </Callout>
                )}

                <div style={CARD}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 15, fontWeight: 700 }}>{post.idea_title || "Draft"}</span>
                        <Pill tone={STATUS_TONE[post.status]}>{STATUS_LABEL[post.status]}</Pill>
                        <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text-muted)" }}>
                            {dirty ? "Unsaved changes" : `Saved ${relTime(post.updated_at)}`}
                        </span>
                    </div>

                    {/* Platforms */}
                    <div style={{ marginBottom: 16 }}>
                        <span style={LABEL}>Post to</span>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {PLATFORMS.map((p) => {
                                const on = form.platforms.includes(p.id);
                                const over = composed.length > p.limit;
                                return (
                                    <Chip key={p.id} on={on} onClick={() => set("platforms", on ? form.platforms.filter((x) => x !== p.id) : [...form.platforms, p.id])}>
                                        {on && <Check size={12} />}
                                        {p.label}
                                        <span style={{ fontFamily: MONO, fontSize: 10, opacity: 0.8, color: on && over ? TONE.crit.fg : undefined }}>
                                            {p.limit.toLocaleString("en-US")} max
                                        </span>
                                    </Chip>
                                );
                            })}
                        </div>
                    </div>

                    {/* Caption */}
                    <div style={{ marginBottom: 8 }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                            <label style={LABEL} htmlFor={`cap-${post.id}`}>Caption</label>
                            <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 10.5, color: "var(--text-muted)" }}>
                                {form.platforms.length
                                    ? form.platforms.map((id) => {
                                        const lim = PLATFORMS.find((p) => p.id === id)?.limit ?? 0;
                                        const over = composed.length > lim;
                                        return (
                                            <span key={id} style={{ marginLeft: 10, color: over ? TONE.crit.fg : undefined, fontWeight: over ? 700 : 400 }}>
                                                {platformLabel(id)} {composed.length.toLocaleString("en-US")}/{lim.toLocaleString("en-US")}
                                            </span>
                                        );
                                    })
                                    : `${composed.length.toLocaleString("en-US")} characters`}
                            </span>
                        </div>
                        <textarea id={`cap-${post.id}`} rows={7} style={{ ...INPUT, fontSize: 13.5, lineHeight: 1.5 }}
                            value={form.caption} onChange={(e) => set("caption", e.target.value)} />
                    </div>

                    <LintList blocking={lint.blocking} warnings={lint.warnings} />

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0 16px" }}>
                        <Btn small icon={Wand2} onClick={() => setRewriteOpen(true)} disabled={saving}>Rewrite with a note</Btn>
                    </div>

                    {/* Variants */}
                    {post.variants?.length > 0 && (
                        <div style={{ marginBottom: 16 }}>
                            <span style={LABEL}>Other versions</span>
                            <div style={{ display: "grid", gap: 8 }}>
                                {post.variants.map((v, i) => {
                                    const current = v.caption === form.caption;
                                    return (
                                        <div key={i} style={{
                                            display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10,
                                            background: "rgba(0,0,0,.2)", border: `1px solid ${current ? "rgba(233,141,32,.4)" : "rgba(255,255,255,.06)"}`,
                                        }}>
                                            <div style={{ flexGrow: 1, minWidth: 0 }}>
                                                {v.angle && <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--accent-amber)", marginBottom: 3 }}>{v.angle}</div>}
                                                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{v.caption}</div>
                                            </div>
                                            <Btn small kind={current ? "subtle" : "ghost"} disabled={current} icon={current ? Check : undefined}
                                                 onClick={() => set("caption", v.caption)}>
                                                {current ? "In use" : "Use this"}
                                            </Btn>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Hashtags */}
                    <div style={{ marginBottom: 16 }}>
                        <span style={LABEL}>Hashtags <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>(added after the caption, 8 at most)</span></span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            {form.hashtags.map((t) => (
                                <span key={t} style={{
                                    display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 6px 4px 10px", borderRadius: 20,
                                    background: "rgba(74,158,255,.12)", color: "#4a9eff", fontSize: 12, fontWeight: 600,
                                }}>
                                    #{t.replace(/^#+/, "")}
                                    <button aria-label={`Remove ${t}`} onClick={() => set("hashtags", form.hashtags.filter((x) => x !== t))} style={{
                                        appearance: "none", background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 2, display: "inline-flex",
                                    }}><X size={11} /></button>
                                </span>
                            ))}
                            <input value={tagDraft} onChange={(e) => setTagDraft(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
                                onBlur={addTag}
                                placeholder="Add a hashtag" aria-label="Add a hashtag"
                                style={{ ...INPUT, width: 160, padding: "5px 10px", fontSize: 12 }} />
                        </div>
                    </div>

                    {/* Alt + first comment */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14, marginBottom: 16 }}>
                        <div>
                            <label style={LABEL} htmlFor={`alt-${post.id}`}>Image description <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>(for screen readers)</span></label>
                            <textarea id={`alt-${post.id}`} rows={3} style={{ ...INPUT, fontSize: 12.5 }} value={form.alt_text} onChange={(e) => set("alt_text", e.target.value)} />
                        </div>
                        <div>
                            <label style={LABEL} htmlFor={`fc-${post.id}`}>First comment <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>(optional)</span></label>
                            <textarea id={`fc-${post.id}`} rows={3} style={{ ...INPUT, fontSize: 12.5 }} value={form.first_comment} onChange={(e) => set("first_comment", e.target.value)} />
                        </div>
                    </div>

                    {/* Schedule */}
                    <div style={{ marginBottom: 4 }}>
                        <label style={LABEL} htmlFor={`when-${post.id}`}>When to post</label>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <input id={`when-${post.id}`} type="datetime-local" value={toLocalInput(form.schedule_at)}
                                onChange={(e) => set("schedule_at", fromLocalInput(e.target.value))}
                                style={{ ...INPUT, width: 230, colorScheme: "dark" }} />
                            {form.schedule_at
                                ? <Btn small kind="subtle" onClick={() => set("schedule_at", null)}>Clear</Btn>
                                : <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Empty means as soon as it&apos;s approved.</span>}
                        </div>
                    </div>
                </div>

                {/* Image picker */}
                <ImagePicker post={post} me={me} toast={toast} reloadKey={pickerKey} platforms={form.platforms}
                    selectedId={form.creative_id} selectedUrl={form.image_url}
                    onPick={(c) => setForm((f) => ({ ...f, creative_id: c.id, image_url: c.url }))} />

                {shapeHint && imageSize && (
                    <Callout tone="info" title="Instagram feed works best at 4:5; crop it?"
                        action={form.creative_id
                            ? <Btn small kind="primary" icon={Crop} busy={cropping} onClick={() => void cropTo45()}>Crop to 4:5</Btn>
                            : undefined}>
                        This image is {describeSize(imageSize.width, imageSize.height)}, so Instagram will trim it in the feed.
                        {form.creative_id
                            ? " A 4:5 copy fills more of the screen. Your original stays as it is."
                            : " Pick one of the idea's images above to crop it here."}
                    </Callout>
                )}

                {/* Actions */}
                <div style={{ ...CARD, padding: "14px 18px" }}>
                    {submitErr && <div style={{ marginBottom: 12 }}><Callout tone="crit" title="Couldn't send for approval">{submitErr}</Callout></div>}
                    {blockers.length > 0 && (
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <span style={{ fontWeight: 700, color: "var(--text-secondary)" }}>Before you send it:</span>
                            {blockers.map((b) => <span key={b} style={{ color: TONE.warn.fg }}>{b}</span>)}
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <Btn kind="primary" icon={Send} busy={submitting} disabled={blockers.length > 0 || saving} onClick={() => void submit()}>
                            Send for approval
                        </Btn>
                        <Btn icon={Save} busy={saving && !submitting} disabled={!dirty} onClick={() => void save()}>Save</Btn>
                        {dirty && <Btn kind="subtle" onClick={() => setForm(base)}>Undo changes</Btn>}
                        <Btn kind="subtle" icon={Trash2} style={{ marginLeft: "auto" }} onClick={() => setDeleteOpen(true)}>Delete draft</Btn>
                    </div>
                </div>
            </div>

            {/* Preview */}
            <div style={{ position: "sticky", top: 16 }}>
                <PhonePreview caption={form.caption} hashtags={form.hashtags} image={form.image_url} platforms={form.platforms} firstComment={form.first_comment} />
            </div>

            <RewriteModal open={rewriteOpen} onClose={() => setRewriteOpen(false)}
                onRewrite={async (note) => {
                    if (!(await save(true))) return;
                    try {
                        const { post: fresh } = await api.rewritePost(post.id, note);
                        accept(fresh);
                        setRewriteOpen(false);
                        toast("Rewritten", "Your old caption is kept under Other versions.");
                    } catch (e) {
                        toast("Couldn't rewrite", api.errMsg(e), true);
                    }
                }} />

            <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete this draft?">
                <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 16px" }}>
                    The draft goes away for good. The idea and its images stay, so you can draft it again.
                </p>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <Btn kind="subtle" onClick={() => setDeleteOpen(false)}>Keep it</Btn>
                    <Btn kind="danger" icon={Trash2} onClick={async () => {
                        setDeleteOpen(false);
                        try { await api.deletePost(post.id); onDeleted(); toast("Draft deleted"); }
                        catch (e) { toast("Couldn't delete", api.errMsg(e), true); }
                    }}>Delete</Btn>
                </div>
            </Modal>
        </div>
    );
}

function LintList({ blocking, warnings }: { blocking: string[]; warnings: string[] }) {
    if (!blocking.length && !warnings.length) {
        return <div style={{ fontSize: 11.5, color: TONE.ok.fg, display: "flex", gap: 6, alignItems: "center" }}><Check size={12} /> Wording looks good.</div>;
    }
    return (
        <div style={{ display: "grid", gap: 4 }}>
            {blocking.map((m) => (
                <div key={m} style={{ fontSize: 12, color: TONE.crit.fg, display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <XCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {m}
                </div>
            ))}
            {warnings.map((m) => (
                <div key={m} style={{ fontSize: 12, color: TONE.warn.fg, display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {m}
                </div>
            ))}
        </div>
    );
}

function RewriteModal({ open, onClose, onRewrite }: { open: boolean; onClose: () => void; onRewrite: (note: string) => Promise<void> }) {
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const quick = ["Shorter", "Warmer and more personal", "Lead with a question", "Less salesy", "Simpler words"];
    return (
        <Modal open={open} onClose={onClose} title="Rewrite the caption">
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 12px" }}>
                Say what you want changed. Any unsaved edits are saved first, and your current caption is kept as another version.
            </p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                {quick.map((q) => <Chip key={q} on={note === q} onClick={() => setNote(q)}>{q}</Chip>)}
            </div>
            <textarea rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Mention it folds away under the bed" style={INPUT} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
                <Btn kind="subtle" onClick={onClose}>Cancel</Btn>
                <Btn kind="primary" icon={Wand2} busy={busy} disabled={!note.trim()}
                     onClick={async () => { setBusy(true); await onRewrite(note.trim()); setBusy(false); setNote(""); }}>
                    {busy ? "Rewriting" : "Rewrite"}
                </Btn>
            </div>
        </Modal>
    );
}

// ── Image picker (the idea's images) ────────────────────────────────────────

function ImagePicker({ post, me, toast, selectedId, selectedUrl, onPick, reloadKey, platforms }: {
    post: api.Post; me: string | undefined; toast: ToastFn;
    selectedId: string | null; selectedUrl: string | null; reloadKey: number; platforms: string[];
    onPick: (c: api.Creative) => void;
}) {
    const [items, setItems] = useState<api.Creative[]>([]);
    const [loading, setLoading] = useState(Boolean(post.idea_id));
    const [making, setMaking] = useState(false);

    const load = useCallback(async () => {
        if (!post.idea_id) return;
        try {
            const { creatives } = await api.getCreatives({ idea_id: post.idea_id, limit: 60 });
            setItems((creatives ?? []).filter((c) => c.status !== "rejected"));
        } catch {
            // The picker is a convenience; the error shows as an empty grid with Retry.
        } finally {
            setLoading(false);
        }
    }, [post.idea_id]);

    useEffect(() => { void load(); }, [load, reloadKey]);
    const pending = items.some((c) => c.status === "pending");
    useVisibleInterval(load, 6000, pending);

    // Images started by "Draft post" belong to this post. When the first one is
    // ready and nothing is picked yet, use it, matching what the server does, so
    // the editor never shows "Pick an image" for an image that already exists.
    useEffect(() => {
        if (selectedUrl) return;
        const mine = items.find((c) => c.post_id === post.id && c.status === "ready" && c.url);
        if (mine) onPick(mine);
    }, [items, selectedUrl, post.id, onPick]);

    const make = async () => {
        if (!post.idea_id) return;
        setMaking(true);
        try {
            // A post headed for Instagram gets the feed's 4:5; otherwise the idea's own shape.
            const aspect = platforms.includes("instagram") ? "4:5" as const : undefined;
            const { creatives } = await api.makeCreatives(post.idea_id, { count: 2, aspect, post_id: post.id, created_by: me });
            setItems((list) => [...(creatives ?? []), ...list]);
            toast("Making images", "They'll appear here in a minute or two.");
        } catch (e) {
            toast("Couldn't start images", api.errMsg(e), true);
        } finally {
            setMaking(false);
        }
    };

    const usable = items.filter((c) => c.status === "favorite" || c.status === "ready" || c.status === "pending");
    const sorted = [...usable].sort((a, b) => (a.status === "favorite" ? -1 : 0) - (b.status === "favorite" ? -1 : 0));

    return (
        <div style={CARD}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13.5, fontWeight: 700 }}>Image</span>
                {pending && <span style={{ fontSize: 11.5, color: "var(--text-muted)", display: "inline-flex", gap: 6, alignItems: "center" }}><Loader size={12} className="spin" /> Making images</span>}
                {post.idea_id && <Btn small icon={Plus} busy={making} style={{ marginLeft: "auto" }} onClick={() => void make()}>Make images</Btn>}
            </div>
            {loading ? (
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Loading images</div>
            ) : sorted.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    {selectedUrl ? "This post has an image but no others from its idea yet." : "No images for this idea yet."}
                    {post.idea_id ? " Press Make images and pick one when they're ready." : ""}
                </div>
            ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 10 }}>
                    {sorted.map((c) => {
                        const on = c.id === selectedId || (!selectedId && c.url === selectedUrl);
                        return (
                            <button key={c.id} disabled={c.status === "pending" || !c.url} onClick={() => onPick(c)}
                                aria-pressed={on} title={c.status === "pending" ? "Still being made" : "Use this image"}
                                style={{
                                    appearance: "none", padding: 0, cursor: c.status === "pending" ? "wait" : "pointer", position: "relative",
                                    borderRadius: 10, overflow: "hidden", aspectRatio: "1 / 1", background: "rgba(0,0,0,.3)",
                                    border: `2px solid ${on ? "var(--accent-orange)" : "transparent"}`,
                                    boxShadow: on ? "0 0 0 3px rgba(233,141,32,.2)" : "none",
                                }}>
                                {c.status === "pending" || !c.url ? (
                                    <div style={{ display: "grid", placeItems: "center", height: "100%", color: "var(--text-muted)" }}><Loader size={16} className="spin" /></div>
                                ) : (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={c.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                                )}
                                {c.aspect && (
                                    <span style={{
                                        position: "absolute", bottom: 5, left: 5, fontSize: 9.5, fontWeight: 700, color: "#fff",
                                        background: "rgba(0,0,0,.6)", borderRadius: 20, padding: "1px 6px",
                                    }}>{c.aspect}</span>
                                )}
                                {c.status === "favorite" && (
                                    <span style={{ position: "absolute", top: 5, left: 5, color: "#f43f5e", background: "rgba(0,0,0,.55)", borderRadius: 20, padding: 3, display: "inline-flex" }}>
                                        <Heart size={11} fill="currentColor" />
                                    </span>
                                )}
                                {on && (
                                    <span style={{ position: "absolute", top: 5, right: 5, color: "#1a1a1c", background: "var(--accent-orange)", borderRadius: 20, padding: 3, display: "inline-flex" }}>
                                        <Check size={11} />
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ── Phone-style preview ─────────────────────────────────────────────────────

function PhonePreview({ caption, hashtags, image, platforms, firstComment }: {
    caption: string; hashtags: string[]; image: string | null; platforms: string[]; firstComment?: string | null;
}) {
    const [pv, setPv] = useState<string | null>(null);
    const active = pv && platforms.includes(pv) ? pv : platforms[0] ?? "instagram";
    const tags = hashtags.map((t) => "#" + t.replace(/^#+/, "")).join(" ");
    const truncate = active === "tiktok" && caption.length > 150;
    // The image's real shape once it loads; until then, the platform's usual frame.
    const size = useImageSize(image);
    const ratio = size ? `${size.width} / ${size.height}` : active === "tiktok" ? "9 / 16" : active === "instagram" ? "4 / 5" : "1 / 1";

    return (
        <div>
            {platforms.length > 1 && (
                <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
                    {platforms.map((p) => <Chip key={p} on={p === active} onClick={() => setPv(p)}>{platformLabel(p)}</Chip>)}
                </div>
            )}
            <div style={{
                borderRadius: 26, padding: 8, background: "linear-gradient(160deg, #2a2a2e, #141416)",
                border: "1px solid rgba(255,255,255,.09)", boxShadow: "0 18px 40px rgba(0,0,0,.5)",
            }}>
                <div style={{ borderRadius: 19, overflow: "hidden", background: "#0d0d0f" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px" }}>
                        <div style={{ width: 26, height: 26, borderRadius: "50%", background: "linear-gradient(140deg, var(--accent-amber), var(--accent-orange))", flexShrink: 0 }} />
                        <span style={{ fontSize: 12, fontWeight: 700 }}>leapsandrebounds</span>
                        <span style={{ marginLeft: "auto", fontSize: 9.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(184,180,174,.45)", fontWeight: 700 }}>
                            {platformLabel(active)}
                        </span>
                    </div>
                    <div style={{
                        aspectRatio: ratio,
                        background: "radial-gradient(circle at 32% 28%, rgba(233,141,32,.22), transparent 58%), #18181b",
                        display: "grid", placeItems: "center", overflow: "hidden",
                    }}>
                        {image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                        ) : (
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)", display: "inline-flex", gap: 6, alignItems: "center" }}><ImageIcon size={13} /> No image yet</span>
                        )}
                    </div>
                    <div style={{ padding: "10px 12px 14px", fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        <strong style={{ marginRight: 6 }}>leapsandrebounds</strong>
                        {caption ? (truncate ? <>{caption.slice(0, 150)}<span style={{ color: "rgba(184,180,174,.45)" }}> ... more</span></> : caption)
                                 : <span style={{ color: "var(--text-muted)" }}>Your caption shows here.</span>}
                        {tags && <><br /><br /><span style={{ color: "#4a9eff" }}>{tags}</span></>}
                        {firstComment && (
                            <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid rgba(255,255,255,.06)", fontSize: 12, color: "var(--text-secondary)" }}>
                                <strong style={{ marginRight: 6 }}>leapsandrebounds</strong>{firstComment}
                            </div>
                        )}
                    </div>
                </div>
            </div>
            <p style={{ fontSize: 11, color: "rgba(184,180,174,.45)", margin: "8px 4px 0" }}>
                A preview. Each app crops and wraps a little differently.
            </p>
        </div>
    );
}

// ── Review ──────────────────────────────────────────────────────────────────

function whenText(iso: string | null) {
    if (!iso) return "as soon as you approve";
    return `on ${fmtDateTime(iso)}`;
}

function ReviewPanel({ post, toast, onChange }: {
    post: api.Post; toast: ToastFn; onChange: (p: api.Post) => void;
}) {
    const [editing, setEditing] = useState(false);
    const [caption, setCaption] = useState(post.caption);
    const [scheduleAt, setScheduleAt] = useState<string | null>(post.schedule_at);
    const [confirm, setConfirm] = useState(false);
    const [sendBack, setSendBack] = useState(false);
    const [busy, setBusy] = useState<"approve" | "reject" | "withdraw" | "sync" | null>(null);
    const [err, setErr] = useState<string | null>(null);

    const edited: Record<string, unknown> = {};
    if (caption !== post.caption) edited.caption = caption;
    if (scheduleAt !== post.schedule_at) edited.schedule_at = scheduleAt;
    const hasEdits = Object.keys(edited).length > 0;

    const lint = lintCopy(composedText(caption, post.hashtags), { platforms: post.platforms });
    const scheduleInPast = scheduleAt ? new Date(scheduleAt).getTime() < Date.now() : false;

    const sync = async (quiet = false) => {
        setBusy("sync");
        try {
            const { post: fresh } = await api.syncPost(post.id);
            onChange(fresh);
            if (!quiet && fresh.status === "in_review") toast("Still waiting for approval");
            return fresh;
        } catch (e) {
            if (!quiet) toast("Couldn't check", api.errMsg(e), true);
            return null;
        } finally {
            setBusy(null);
        }
    };

    const approve = async () => {
        if (!post.approval_task_id) return;
        setConfirm(false);
        setErr(null);
        setBusy("approve");
        try {
            await api.approveTask(post.approval_task_id, hasEdits ? { edited_input: edited } : {});
        } catch (e) {
            // The approve call can fail AFTER the publish attempt ran (it reports
            // tool failures as a 500 with the task attached), so sync either way
            // and let the post's own status say what happened.
            setErr(api.errMsg(e));
        }
        const fresh = await sync(true);
        setBusy(null);
        if (fresh?.status === "scheduled") toast("Approved and scheduled", `${fresh.platforms.map(platformLabel).join(", ")} ${whenText(fresh.schedule_at)}.`);
        else if (fresh?.status === "published") toast("Approved and posted", fresh.platforms.map(platformLabel).join(", "));
        else if (fresh?.status === "failed") toast("Approved, but posting failed", "See the details on the post.", true);
    };

    const reject = async (reason: string) => {
        if (!post.approval_task_id) return;
        setSendBack(false);
        setBusy("reject");
        try {
            await api.rejectTask(post.approval_task_id, reason);
            await sync(true);
            toast("Sent back", "It's in Sent back with your note.");
        } catch (e) {
            toast("Couldn't send it back", api.errMsg(e), true);
        } finally {
            setBusy(null);
        }
    };

    const withdraw = async () => {
        setBusy("withdraw");
        try {
            const { post: fresh } = await api.withdrawPost(post.id);
            onChange(fresh);
            toast("Withdrawn", "It's back in Drafts.");
        } catch (e) {
            toast("Couldn't withdraw", api.errMsg(e), true);
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="social-editor" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 16, alignItems: "start" }}>
            <div style={{ display: "grid", gap: 14 }}>
                <div style={CARD}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 15, fontWeight: 700 }}>{post.idea_title || "Post"}</span>
                        <Pill tone="warn">Waiting for approval</Pill>
                        <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text-muted)" }}>
                            {post.submitted_by ? `Sent by ${post.submitted_by}` : "Sent"} {relTime(post.updated_at)}
                        </span>
                    </div>

                    <dl style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "8px 14px", fontSize: 12.5, margin: 0 }}>
                        <Row k="Posts to"><strong>{post.platforms.map(platformLabel).join(", ") || "No platform"}</strong></Row>
                        <Row k="When">{scheduleAt ? fmtDateTime(scheduleAt) : "As soon as it's approved"}</Row>
                        <Row k="Caption">
                            {editing ? (
                                <textarea rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} style={{ ...INPUT, fontSize: 13 }} />
                            ) : <span style={{ whiteSpace: "pre-wrap" }}>{caption}</span>}
                        </Row>
                        {post.hashtags.length > 0 && <Row k="Hashtags"><span style={{ color: "#4a9eff" }}>{post.hashtags.map((t) => "#" + t.replace(/^#+/, "")).join(" ")}</span></Row>}
                        {post.first_comment && <Row k="First comment">{post.first_comment}</Row>}
                        {post.alt_text && <Row k="Image description">{post.alt_text}</Row>}
                        {editing && (
                            <Row k="Change time">
                                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                    <input type="datetime-local" value={toLocalInput(scheduleAt)} onChange={(e) => setScheduleAt(fromLocalInput(e.target.value))}
                                        style={{ ...INPUT, width: 230, colorScheme: "dark" }} />
                                    {scheduleAt && <Btn small kind="subtle" onClick={() => setScheduleAt(null)}>Post on approval</Btn>}
                                </div>
                            </Row>
                        )}
                    </dl>

                    {(editing || lint.blocking.length > 0 || lint.warnings.length > 0) && (
                        <div style={{ marginTop: 12 }}><LintList blocking={lint.blocking} warnings={lint.warnings} /></div>
                    )}

                    <div style={{ marginTop: 12 }}>
                        {editing ? (
                            <Btn small kind="subtle" onClick={() => { setEditing(false); setCaption(post.caption); setScheduleAt(post.schedule_at); }}>Discard my edits</Btn>
                        ) : (
                            <Btn small kind="subtle" icon={PenLine} onClick={() => setEditing(true)}>Make a last edit</Btn>
                        )}
                    </div>
                </div>

                <div style={{ ...CARD, padding: "14px 18px" }}>
                    {err && <div style={{ marginBottom: 12 }}><Callout tone="crit" title="Approval didn't go through">{err}</Callout></div>}
                    {!post.approval_task_id ? (
                        <Callout tone="warn" title="The approval request is missing"
                                 action={<Btn small icon={RefreshCw} busy={busy === "sync"} onClick={() => void sync()}>Check again</Btn>}>
                            This post was sent but has no approval request attached yet. Check again, or withdraw it and send it once more.
                        </Callout>
                    ) : (
                        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 12px", display: "flex", gap: 7, alignItems: "flex-start" }}>
                            <ShieldCheck size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                            <span>Approving is the real publish step: it schedules the post on the platforms above. You can approve your own post, so give it one last read first.</span>
                        </p>
                    )}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 12 }}>
                        <Btn kind="primary" icon={CheckCircle2} busy={busy === "approve"}
                             disabled={!post.approval_task_id || Boolean(busy) || lint.blocking.length > 0 || scheduleInPast}
                             title={scheduleInPast ? "The scheduled time has passed. Change it first." : undefined}
                             onClick={() => setConfirm(true)}>
                            Approve &amp; schedule
                        </Btn>
                        <Btn kind="danger" icon={Undo2} busy={busy === "reject"} disabled={!post.approval_task_id || Boolean(busy)} onClick={() => setSendBack(true)}>
                            Send back
                        </Btn>
                        <Btn kind="subtle" icon={RefreshCw} busy={busy === "sync"} disabled={Boolean(busy)} onClick={() => void sync()}>Check status</Btn>
                        <Btn kind="subtle" busy={busy === "withdraw"} disabled={Boolean(busy)} style={{ marginLeft: "auto" }} onClick={() => void withdraw()}>
                            Withdraw to drafts
                        </Btn>
                    </div>
                    {scheduleInPast && (
                        <div style={{ fontSize: 12, color: TONE.warn.fg, marginTop: 10 }}>The scheduled time has passed. Use Make a last edit to pick a new time, or post on approval.</div>
                    )}
                </div>
            </div>

            <div style={{ position: "sticky", top: 16 }}>
                <PhonePreview caption={caption} hashtags={post.hashtags} image={api.postImage(post)} platforms={post.platforms} firstComment={post.first_comment} />
            </div>

            <Modal open={confirm} onClose={() => setConfirm(false)} title="Approve and schedule this post?">
                <div style={{ display: "grid", gap: 12, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>
                    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 10, background: "rgba(233,141,32,.08)", border: "1px solid rgba(233,141,32,.25)" }}>
                        <CalendarClock size={16} color="var(--accent-amber)" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div>
                            This will go to <strong style={{ color: "var(--text-primary)" }}>{post.platforms.map(platformLabel).join(", ")}</strong>{" "}
                            <strong style={{ color: "var(--text-primary)" }}>{whenText(scheduleAt)}</strong>.
                        </div>
                    </div>
                    {hasEdits && <div>Your last edits ({Object.keys(edited).map((k) => k === "schedule_at" ? "time" : k).join(" and ")}) will be used.</div>}
                    <div>Once approved it is handed to the platforms, so it can&apos;t be pulled back from here.</div>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
                    <Btn kind="subtle" onClick={() => setConfirm(false)}>Not yet</Btn>
                    <Btn kind="primary" icon={Send} onClick={() => void approve()}>Yes, approve &amp; schedule</Btn>
                </div>
            </Modal>

            <SendBackModal open={sendBack} onClose={() => setSendBack(false)} onConfirm={(r) => void reject(r)} />
        </div>
    );
}

function SendBackModal({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
    const [reason, setReason] = useState("");
    return (
        <Modal open={open} onClose={onClose} title="Send this post back?">
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 12px" }}>
                Say what needs to change. Your note shows at the top of the draft.
            </p>
            <textarea rows={3} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Use the photo with the stability bar" style={INPUT} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
                <Btn kind="subtle" onClick={onClose}>Cancel</Btn>
                <Btn kind="danger" icon={Undo2} disabled={reason.trim().length < 3} onClick={() => { onConfirm(reason.trim()); setReason(""); }}>Send back</Btn>
            </div>
        </Modal>
    );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
    return (
        <>
            <dt style={{ color: "rgba(184,180,174,.45)", fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 700, paddingTop: 2 }}>{k}</dt>
            <dd style={{ margin: 0, minWidth: 0 }}>{children}</dd>
        </>
    );
}

// ── Scheduled, published, failed ────────────────────────────────────────────

function ResultPanel({ post, me, toast, onChange, onSelect }: {
    post: api.Post; me: string | undefined; toast: ToastFn; onChange: (p: api.Post) => void; onSelect: (id: string) => void;
}) {
    const [busy, setBusy] = useState<"sync" | "redraft" | null>(null);
    const failure = post.status === "failed" ? failureText(post.publish_result) : null;

    const sync = async () => {
        setBusy("sync");
        try {
            const { post: fresh } = await api.syncPost(post.id);
            onChange(fresh);
            toast("Up to date", STATUS_LABEL[fresh.status]);
        } catch (e) {
            toast("Couldn't check", api.errMsg(e), true);
        } finally {
            setBusy(null);
        }
    };

    const redraft = async () => {
        if (!post.idea_id) return;
        setBusy("redraft");
        try {
            const { post: fresh } = await api.draftFromIdea(post.idea_id, { platforms: post.platforms, created_by: me });
            onChange(fresh);
            onSelect(fresh.id);
            toast("New draft ready");
        } catch (e) {
            toast("Couldn't write a draft", api.errMsg(e), true);
        } finally {
            setBusy(null);
        }
    };

    const icon = post.status === "failed" ? <XCircle size={18} color={TONE.crit.fg} />
        : post.status === "published" ? <CheckCircle2 size={18} color={TONE.ok.fg} />
        : <Clock size={18} color={TONE.info.fg} />;

    return (
        <div className="social-editor" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 16, alignItems: "start" }}>
            <div style={{ display: "grid", gap: 14 }}>
                <div style={CARD}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
                        {icon}
                        <span style={{ fontSize: 15, fontWeight: 700 }}>{post.idea_title || "Post"}</span>
                        <Pill tone={STATUS_TONE[post.status]}>{STATUS_LABEL[post.status]}</Pill>
                    </div>
                    <dl style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "8px 14px", fontSize: 12.5, margin: 0 }}>
                        <Row k="Platforms"><strong>{post.platforms.map(platformLabel).join(", ")}</strong></Row>
                        <Row k="When">{post.schedule_at ? fmtDateTime(post.schedule_at) : post.reviewed_at ? `Right after approval, ${fmtDateTime(post.reviewed_at)}` : "Right after approval"}</Row>
                        {post.approved_by && <Row k="Approved by">{post.approved_by}{post.reviewed_at ? `, ${relTime(post.reviewed_at)}` : ""}</Row>}
                        {post.submitted_by && <Row k="Sent by">{post.submitted_by}</Row>}
                        {post.upload_post_id && <Row k="Reference"><span style={{ fontFamily: MONO, fontSize: 11.5 }}>{post.upload_post_id}</span></Row>}
                    </dl>
                    {failure && (
                        <div style={{ marginTop: 14 }}>
                            <Callout tone="crit" title="Posting failed">{failure}</Callout>
                        </div>
                    )}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
                        <Btn icon={RefreshCw} busy={busy === "sync"} disabled={Boolean(busy)} onClick={() => void sync()}>Check status</Btn>
                        {post.status === "failed" && post.idea_id && (
                            <Btn kind="primary" icon={PenLine} busy={busy === "redraft"} disabled={Boolean(busy)} onClick={() => void redraft()}>
                                Start a new draft from this idea
                            </Btn>
                        )}
                    </div>
                </div>
            </div>
            <div style={{ position: "sticky", top: 16 }}>
                <PhonePreview caption={post.caption} hashtags={post.hashtags} image={api.postImage(post)} platforms={post.platforms} firstComment={post.first_comment} />
            </div>
        </div>
    );
}

function failureText(r: Record<string, unknown> | null): string {
    if (!r) return "No details came back.";
    const e = r.error ?? r.message ?? r.detail;
    if (typeof e === "string" && e.trim()) return e.replace(/^Error:\s*/, "");
    try { return JSON.stringify(r).slice(0, 400); } catch { return "No details came back."; }
}
