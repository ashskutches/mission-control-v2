"use client";

/**
 * Creative: product-accurate images made from an idea's visual brief, grouped
 * by idea. Favorite the good ones, reject the rest, download, crop to another
 * shape (4:5 for the Instagram feed), or put one straight into a post. Images take a minute or two, so pending tiles poll
 * every 6 seconds until they settle.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    Image as ImageIcon, Heart, Download, Trash2, PenLine, Sparkles, Loader, AlertTriangle, RefreshCw, ChevronDown, Crop,
} from "lucide-react";
import * as api from "./api";
import type { PostsState } from "./PostsTab";
import { CROP_ASPECTS, CROP_FOCUSES, aspectChipLabel, aspectLabel, cssRatio, defaultMakeAspect, type CropAspect, type CropFocus } from "./aspect";
import {
    Btn, CARD, Callout, Chip, Empty, INPUT, LABEL, Loading, MONO, Modal, TONE, relTime, useVisibleInterval, type ToastFn,
} from "./ui";

export default function CreativeTab({
    me, toast, focusIdeaId, posts, onOpenPost, onGoToIdeas,
}: {
    me: string | undefined;
    toast: ToastFn;
    focusIdeaId: string | null;
    posts: PostsState;
    onOpenPost: (id: string) => void;
    onGoToIdeas: () => void;
}) {
    const [creatives, setCreatives] = useState<api.Creative[]>([]);
    const [ideas, setIdeas] = useState<Record<string, api.Idea>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<Record<string, boolean>>({});
    const [moreFor, setMoreFor] = useState<api.Idea | null>(null);

    const loadCreatives = useCallback(async () => {
        const { creatives } = await api.getCreatives({ limit: 100 });
        setCreatives((creatives ?? []).filter((c) => c.status !== "rejected"));
    }, []);

    const load = useCallback(async () => {
        setError(null);
        try {
            const [, ideaRes] = await Promise.all([
                loadCreatives(),
                api.getIdeas({ status: api.ALL_IDEA_STATUSES, limit: 200 }),
            ]);
            const map: Record<string, api.Idea> = {};
            (ideaRes.ideas ?? []).forEach((i) => { map[i.id] = i; });
            setIdeas(map);
        } catch (e) {
            setError(api.errMsg(e));
        } finally {
            setLoading(false);
        }
    }, [loadCreatives]);

    useEffect(() => { void load(); }, [load]);

    const anyPending = creatives.some((c) => c.status === "pending");
    const poll = useCallback(() => { void loadCreatives().catch(() => {}); }, [loadCreatives]);
    useVisibleInterval(poll, 6000, anyPending);

    // Group by idea, newest activity first, the focused idea on top.
    const groups = useMemo(() => {
        const by = new Map<string, api.Creative[]>();
        creatives.forEach((c) => {
            const k = c.idea_id ?? "none";
            by.set(k, [...(by.get(k) ?? []), c]);
        });
        const list = Array.from(by.entries()).map(([ideaId, items]) => ({
            ideaId, items, newest: Math.max(...items.map((c) => new Date(c.created_at).getTime() || 0)),
        }));
        list.sort((a, b) => (a.ideaId === focusIdeaId ? -1 : b.ideaId === focusIdeaId ? 1 : b.newest - a.newest));
        return list;
    }, [creatives, focusIdeaId]);

    const setStatus = async (c: api.Creative, status: "favorite" | "ready" | "rejected") => {
        const before = creatives;
        setCreatives((list) => status === "rejected" ? list.filter((x) => x.id !== c.id) : list.map((x) => (x.id === c.id ? { ...x, status } : x)));
        try {
            await api.updateCreative(c.id, status);
            if (status === "rejected") toast("Image removed");
        } catch (e) {
            setCreatives(before);
            toast("That didn't save", api.errMsg(e), true);
        }
    };

    const crop = async (c: api.Creative, aspect: CropAspect, focus: CropFocus) => {
        setBusy((b) => ({ ...b, [`crop:${c.id}`]: true }));
        try {
            const { creative } = await api.cropCreative(c.id, { aspect, focus, created_by: me });
            setCreatives((list) => {
                const i = list.findIndex((x) => x.id === c.id);
                const next = list.filter((x) => x.id !== creative.id);
                next.splice(i < 0 ? 0 : i, 0, creative);
                return next;
            });
            toast(`Cropped to ${aspect}`, "The new image sits next to the original, which is unchanged.");
        } catch (e) {
            toast("Couldn't crop this image", api.errMsg(e), true);
        } finally {
            setBusy((b) => ({ ...b, [`crop:${c.id}`]: false }));
        }
    };

    const attachToPost = async (c: api.Creative) => {
        if (!c.idea_id) return;
        setBusy((b) => ({ ...b, [c.id]: true }));
        try {
            // An open draft for this idea gets the image; otherwise write one.
            const open = posts.posts
                .filter((p) => p.idea_id === c.idea_id && (p.status === "draft" || p.status === "changes_requested"))
                .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];
            let postId = open?.id;
            if (!postId) {
                const { post } = await api.draftFromIdea(c.idea_id, { created_by: me });
                posts.upsert(post);
                postId = post.id;
            }
            const { post } = await api.updatePost(postId, { creative_id: c.id });
            posts.upsert(post);
            toast(open ? "Image added to your draft" : "Draft written with this image");
            onOpenPost(postId);
        } catch (e) {
            toast("Couldn't use this image", api.errMsg(e), true);
        } finally {
            setBusy((b) => ({ ...b, [c.id]: false }));
        }
    };

    if (loading) return <Loading>Loading images</Loading>;
    if (error) {
        return (
            <Callout tone="crit" title="Couldn't load images" action={<Btn small icon={RefreshCw} onClick={() => { setLoading(true); void load(); }}>Try again</Btn>}>
                {error}
            </Callout>
        );
    }
    if (!groups.length) {
        return (
            <Empty icon={ImageIcon} title="No images yet" action={<Btn kind="primary" icon={Sparkles} onClick={onGoToIdeas}>Pick an idea</Btn>}>
                Images are made from an idea&apos;s visual brief, using our real product photos as reference.
                Open Ideas and press Make images on one you like.
            </Empty>
        );
    }

    return (
        <div style={{ display: "grid", gap: 18 }}>
            {groups.map(({ ideaId, items }) => {
                const idea = ideas[ideaId];
                return (
                    <motion.div key={ideaId} layout style={{
                        ...CARD,
                        borderColor: ideaId === focusIdeaId ? "rgba(233,141,32,.45)" : undefined,
                    }}>
                        <GroupHeader idea={idea} count={items.length} onMore={idea ? () => setMoreFor(idea) : undefined} />
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12, marginTop: 14 }}>
                            <AnimatePresence initial={false}>
                                {items.map((c) => (
                                    <motion.div key={c.id} layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}>
                                        <Tile c={c} busy={Boolean(busy[c.id])} cropping={Boolean(busy[`crop:${c.id}`])}
                                            onCrop={(aspect, focus) => void crop(c, aspect, focus)}
                                            onFavorite={() => void setStatus(c, c.status === "favorite" ? "ready" : "favorite")}
                                            onReject={() => void setStatus(c, "rejected")}
                                            onUse={() => void attachToPost(c)} />
                                    </motion.div>
                                ))}
                            </AnimatePresence>
                        </div>
                    </motion.div>
                );
            })}

            <MoreModal
                key={moreFor?.id ?? "none"}
                idea={moreFor}
                onClose={() => setMoreFor(null)}
                onMake={async (b) => {
                    const idea = moreFor!;
                    try {
                        const { creatives: fresh } = await api.makeCreatives(idea.id, { ...b, created_by: me });
                        setCreatives((list) => [...(fresh ?? []), ...list]);
                        setMoreFor(null);
                        toast("Making more images", "They'll appear here in a minute or two.");
                    } catch (e) {
                        toast("Couldn't start images", api.errMsg(e), true);
                    }
                }}
            />
        </div>
    );
}

function GroupHeader({ idea, count, onMore }: { idea: api.Idea | undefined; count: number; onMore?: () => void }) {
    const [open, setOpen] = useState(false);
    return (
        <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 15, fontWeight: 700 }}>{idea?.title ?? "Images without an idea"}</span>
                <span style={{ fontFamily: MONO, fontSize: 11, color: "var(--text-muted)" }}>{count}</span>
                {onMore && <Btn small icon={Sparkles} style={{ marginLeft: "auto" }} onClick={onMore}>More like this</Btn>}
            </div>
            {idea && (
                <>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 6 }}>
                        <span style={{ color: "var(--text-muted)" }}>Text on image: </span>
                        {idea.overlay_text ? <>&ldquo;{idea.overlay_text}&rdquo;</> : "none"}
                        <span style={{ color: "var(--text-muted)" }}> · {aspectLabel(idea.aspect)}</span>
                    </div>
                    <button onClick={() => setOpen(!open)} aria-expanded={open} style={{
                        appearance: "none", background: "none", border: 0, cursor: "pointer", padding: "6px 0 0", fontFamily: "inherit",
                        color: "var(--text-muted)", fontSize: 12, display: "inline-flex", gap: 5, alignItems: "center",
                    }}>
                        <motion.span animate={{ rotate: open ? 0 : -90 }} style={{ display: "inline-flex" }}><ChevronDown size={13} /></motion.span>
                        The brief these were made from
                    </button>
                    <AnimatePresence initial={false}>
                        {open && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
                                <p style={{ fontSize: 12.5, color: "var(--text-secondary)", whiteSpace: "pre-wrap", lineHeight: 1.55, margin: "8px 0 0", padding: "10px 12px", background: "rgba(0,0,0,.2)", borderRadius: 10 }}>
                                    {idea.visual_brief}
                                </p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </>
            )}
        </div>
    );
}

function Tile({ c, busy, cropping, onFavorite, onReject, onUse, onCrop }: {
    c: api.Creative; busy: boolean; cropping: boolean; onFavorite: () => void; onReject: () => void; onUse: () => void;
    onCrop: (aspect: CropAspect, focus: CropFocus) => void;
}) {
    const ratio = cssRatio(c.aspect);
    const fav = c.status === "favorite";
    const done = (c.status === "ready" || c.status === "favorite") && Boolean(c.url);

    return (
        <div style={{
            borderRadius: 12, overflow: "hidden", background: "rgba(0,0,0,.25)",
            border: `1px solid ${fav ? "rgba(244,63,94,.45)" : "rgba(255,255,255,.07)"}`,
        }}>
            <div style={{ position: "relative", aspectRatio: ratio, maxHeight: 340, display: "grid", placeItems: "center", background: "#141416" }}>
                {c.status === "pending" ? (
                    <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 12, padding: 12 }}>
                        <Loader size={20} className="spin" style={{ marginBottom: 8 }} />
                        <div>Making this image</div>
                        <div style={{ fontSize: 11, opacity: 0.7 }}>started {relTime(c.created_at)}</div>
                    </div>
                ) : c.status === "failed" || !c.url ? (
                    <div style={{ textAlign: "center", color: TONE.crit.fg, fontSize: 12, padding: 14 }}>
                        <AlertTriangle size={18} style={{ marginBottom: 6 }} />
                        <div style={{ fontWeight: 700 }}>This one didn&apos;t work</div>
                        {c.error && <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>{c.error.slice(0, 140)}</div>}
                    </div>
                ) : (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", width: "100%", height: "100%" }} title="Open full size">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                    </a>
                )}
                {c.status !== "pending" && c.status !== "failed" && c.url && (
                    <button onClick={onFavorite} aria-pressed={fav} aria-label={fav ? "Remove from favorites" : "Add to favorites"} title={fav ? "Favorite" : "Mark as favorite"} style={{
                        position: "absolute", top: 8, right: 8, appearance: "none", cursor: "pointer", border: 0,
                        width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center",
                        background: "rgba(0,0,0,.55)", color: fav ? "#f43f5e" : "#fff", backdropFilter: "blur(4px)",
                    }}>
                        <Heart size={15} fill={fav ? "currentColor" : "none"} />
                    </button>
                )}
                {c.aspect && (
                    <span title={aspectLabel(c.aspect)} style={{
                        position: "absolute", left: 8, bottom: 8, fontSize: 10.5, fontWeight: 700, fontFamily: MONO,
                        padding: "2px 7px", borderRadius: 20, background: "rgba(0,0,0,.6)", color: "#fff", pointerEvents: "none",
                    }}>{c.aspect}</span>
                )}
                {c.post_id && (
                    <span style={{
                        position: "absolute", left: 8, top: 8, fontSize: 10, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase",
                        padding: "3px 8px", borderRadius: 20, background: "rgba(0,0,0,.6)", color: "var(--accent-amber)",
                    }}>In a post</span>
                )}
            </div>
            {c.note && (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "8px 10px 0" }}>
                    <span style={{ fontWeight: 700 }}>Note:</span> {c.note}
                </div>
            )}
            <div style={{ display: "flex", gap: 4, padding: 8, alignItems: "center" }}>
                {c.status !== "pending" && c.status !== "failed" && c.url ? (
                    <>
                        <Btn small kind="primary" icon={PenLine} busy={busy} onClick={onUse}>Use in post</Btn>
                        <a href={c.url} download target="_blank" rel="noopener noreferrer" title="Download" aria-label="Download" style={{
                            display: "inline-grid", placeItems: "center", width: 28, height: 28, borderRadius: 8,
                            color: "var(--text-secondary)", border: "1px solid rgba(255,255,255,.09)", background: "rgba(255,255,255,.04)",
                        }}><Download size={13} /></a>
                    </>
                ) : null}
                {c.status !== "pending" && (
                    <button onClick={onReject} title="Remove" aria-label="Remove" style={{
                        marginLeft: "auto", appearance: "none", cursor: "pointer", width: 28, height: 28, borderRadius: 8,
                        display: "grid", placeItems: "center", color: "var(--text-muted)", background: "transparent", border: "1px solid transparent",
                    }}><Trash2 size={13} /></button>
                )}
            </div>
            {done && <CropControls current={c.aspect} busy={cropping} onCrop={onCrop} />}
        </div>
    );
}

/**
 * "Crop to 4:5" in one click, plus a small menu for 1:1 or 9:16 and which part
 * of a tall image to keep. A crop is a new image; the original stays.
 */
function CropControls({ current, busy, onCrop }: {
    current: string | null; busy: boolean; onCrop: (aspect: CropAspect, focus: CropFocus) => void;
}) {
    const [open, setOpen] = useState(false);
    const options = CROP_ASPECTS.filter((a) => a !== current);
    const [aspect, setAspect] = useState<CropAspect>(options[0] ?? "4:5");
    const [focus, setFocus] = useState<CropFocus>("center");
    if (!options.length) return null;
    const quick = current !== "4:5";

    return (
        <div style={{ padding: "0 8px 8px" }}>
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                {quick && (
                    <Btn small icon={Crop} busy={busy} onClick={() => onCrop("4:5", "center")} title="Make a 4:5 copy for the Instagram feed">
                        Crop to 4:5
                    </Btn>
                )}
                <Btn small kind="subtle" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}
                     icon={quick ? undefined : Crop} title="More crop options">
                    {quick ? "More" : "Crop"}
                    <ChevronDown size={12} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
                </Btn>
            </div>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
                        <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: "rgba(0,0,0,.25)", display: "grid", gap: 8 }}>
                            <div>
                                <span style={LABEL}>Shape</span>
                                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                    {options.map((a) => <Chip key={a} on={aspect === a} onClick={() => setAspect(a)}>{a}</Chip>)}
                                </div>
                            </div>
                            <div>
                                <span style={LABEL}>Keep</span>
                                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                    {CROP_FOCUSES.map((f) => <Chip key={f.id} on={focus === f.id} onClick={() => setFocus(f.id)}>{f.label}</Chip>)}
                                </div>
                                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 5 }}>
                                    Top and Bottom matter when a tall image is cut down. Sides are always trimmed evenly.
                                </div>
                            </div>
                            <div>
                                <Btn small kind="primary" icon={Crop} busy={busy} onClick={() => { onCrop(aspect, focus); setOpen(false); }}>
                                    Crop to {aspect}
                                </Btn>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function MoreModal({ idea, onClose, onMake }: {
    idea: api.Idea | null; onClose: () => void;
    onMake: (b: { count: number; aspect?: api.Aspect; note?: string }) => Promise<void>;
}) {
    const initialAspect = idea ? defaultMakeAspect(idea) : "4:5";
    const [note, setNote] = useState("");
    const [count, setCount] = useState(2);
    const [aspect, setAspect] = useState<api.Aspect>(initialAspect);
    const [busy, setBusy] = useState(false);
    const quick = ["Brighter, morning light", "Closer on the product", "Show the stability bar", "Simpler background", "Warmer, more homey"];

    return (
        <Modal open={Boolean(idea)} onClose={onClose} title="More like this">
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", margin: "0 0 12px" }}>
                Same brief, with your adjustment. Product photos are always used as reference.
            </p>
            <label style={LABEL}>What to change (optional)</label>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                {quick.map((q) => <Chip key={q} on={note === q} onClick={() => setNote(q)}>{q}</Chip>)}
            </div>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Put her in a sunny living room" style={INPUT} />
            <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginTop: 14 }}>
                <div>
                    <span style={LABEL}>How many</span>
                    <div style={{ display: "flex", gap: 6 }}>
                        {[1, 2, 3, 4].map((n) => <Chip key={n} on={count === n} onClick={() => setCount(n)}>{n}</Chip>)}
                    </div>
                </div>
                <div>
                    <span style={LABEL}>Shape</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {api.ASPECTS.map((a) => (
                            <Chip key={a} on={aspect === a} onClick={() => setAspect(a)}>
                                {aspectChipLabel(a)}
                            </Chip>
                        ))}
                    </div>
                </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
                <Btn kind="subtle" onClick={onClose}>Cancel</Btn>
                <Btn kind="primary" icon={Sparkles} busy={busy}
                     onClick={async () => { setBusy(true); await onMake({ count, aspect, note: note.trim() || undefined }); setBusy(false); }}>
                    Make {count} image{count === 1 ? "" : "s"}
                </Btn>
            </div>
        </Modal>
    );
}
