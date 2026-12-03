import { test } from "node:test";
import assert from "node:assert/strict";

import { lintCopy, composedText, MAX_HASHTAGS } from "./lint.ts";

test("clean copy passes with nothing to say", () => {
    const r = lintCopy("Ten easy minutes on the mat before coffee. Who else starts the day this way?");
    assert.deepEqual(r, { blocking: [], warnings: [] });
});

test("em dash, en dash and a spaced hyphen all block", () => {
    assert.equal(lintCopy("Bounce — then breathe").blocking.length, 1);
    assert.equal(lintCopy("Mon–Fri").blocking.length, 1);
    assert.equal(lintCopy("Bounce - then breathe").blocking.length, 1);
    assert.equal(lintCopy("A — B – C - D").blocking.length, 3);
});

test("a hyphen inside a URL is not copy", () => {
    const r = lintCopy("Shop here https://example.com/low-impact - x");
    // The spaced hyphen after the URL still counts; the one inside it does not.
    assert.equal(r.blocking.length, 1);
    assert.equal(r.warnings.length, 0);
});

test("health and outcome claims warn", () => {
    for (const s of [
        "A gentle detox for your body",
        "Great for lymphatic flow",
        "Helps heal sore knees",
        "Burn fat fast",
        "Fat burning cardio",
        "Your weight loss journey",
        "Lose weight at home",
        "Guaranteed results",
        "Clinically proven",
        "Doctor recommended",
        "Reverses ageing",
        "Say goodbye to cellulite",
        "Flush out toxins",
        "An immune boost every morning",
        "Prevents falls",
        "Built for injury prevention",
        "It will cure boredom",
    ]) {
        const r = lintCopy(s);
        assert.equal(r.blocking.length, 0, s);
        assert.ok(r.warnings.some((w) => w.startsWith("Health")), s);
    }
});

test("ordinary words that contain claim stems do not warn", () => {
    for (const s of ["Your health matters", "A secure frame", "Curated playlists", "Healthy habits"]) {
        assert.deepEqual(lintCopy(s).warnings, [], s);
    }
});

test("hyphenated words warn but do not block", () => {
    const r = lintCopy("A low-impact, at-home routine");
    assert.equal(r.blocking.length, 0);
    assert.ok(r.warnings.some((w) => w.includes('"low-impact"') && w.includes('"at-home"')));
});

test("discount wording warns", () => {
    for (const s of ["20% off today", "Big discount", "Use code BOUNCE", "Spring sale"]) {
        assert.ok(lintCopy(s).warnings.some((w) => w.startsWith("Offer")), s);
    }
});

test("over a platform limit warns, per platform", () => {
    const long = "a ".repeat(1200).trim(); // 2399 characters
    const r = lintCopy(long, { platforms: ["instagram", "facebook", "tiktok"] });
    const over = r.warnings.filter((w) => w.startsWith("Too long"));
    assert.equal(over.length, 2);
    assert.ok(over.some((w) => w.includes("Instagram")));
    assert.ok(over.some((w) => w.includes("TikTok")));
});

test("more than eight hashtags warns, counting chips and inline tags", () => {
    const eight = Array.from({ length: MAX_HASHTAGS }, (_, i) => `tag${i}`);
    assert.deepEqual(lintCopy("Hi", { hashtags: eight }).warnings, []);
    assert.ok(lintCopy("Hi #extra", { hashtags: eight }).warnings.some((w) => w.includes("hashtags")));
    assert.ok(lintCopy("Hi", { hashtags: [...eight, "nine"] }).warnings.some((w) => w.includes("9 hashtags")));
});

test("composedText appends normalised hashtags", () => {
    assert.equal(composedText("Hello", []), "Hello");
    assert.equal(composedText("Hello", ["rebounding", "#homegym", " "]), "Hello\n\n#rebounding #homegym");
});
