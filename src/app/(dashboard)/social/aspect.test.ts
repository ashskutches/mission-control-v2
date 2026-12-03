import { test } from "node:test";
import assert from "node:assert/strict";

import {
    ASPECTS, aspectFromSize, aspectLabel, cssRatio, defaultMakeAspect, describeSize, instagramShapeHint, isNonFeedFormat,
} from "./aspect.ts";

test("the picker offers 4:5 first", () => {
    assert.deepEqual(ASPECTS, ["4:5", "1:1", "9:16", "16:9"]);
});

test("Make images defaults to 4:5 for an Instagram feed idea", () => {
    assert.equal(defaultMakeAspect({ platforms: ["instagram", "facebook"], format: "feed image", aspect: "1:1" }), "4:5");
    assert.equal(defaultMakeAspect({ platforms: ["Instagram"], format: "lifestyle photo", aspect: "1:1" }), "4:5");
});

test("a story, reel or thumbnail keeps the shape research chose", () => {
    assert.equal(defaultMakeAspect({ platforms: ["instagram"], format: "story graphic", aspect: "9:16" }), "9:16");
    assert.equal(defaultMakeAspect({ platforms: ["instagram"], format: "video thumbnail", aspect: "16:9" }), "16:9");
    assert.equal(defaultMakeAspect({ platforms: ["facebook"], format: "feed image", aspect: "1:1" }), "1:1");
    assert.equal(defaultMakeAspect({ platforms: [], format: "feed image", aspect: "3:2" }), "1:1");
    assert.equal(isNonFeedFormat("Story graphic"), true);
    assert.equal(isNonFeedFormat("carousel cover"), false);
});

test("pixel sizes map to named shapes", () => {
    assert.equal(aspectFromSize(1003, 1254), "4:5");
    assert.equal(aspectFromSize(1024, 1280), "4:5");
    assert.equal(aspectFromSize(1254, 1254), "1:1");
    assert.equal(aspectFromSize(1024, 1792), "9:16");
    assert.equal(aspectFromSize(1792, 1024), "16:9");
    assert.equal(aspectFromSize(1200, 900), null);
    assert.equal(describeSize(1200, 900), "1.33:1");
    assert.equal(aspectFromSize(0, 10), null);
});

test("css ratios and labels", () => {
    assert.equal(cssRatio("4:5"), "4 / 5");
    assert.equal(cssRatio(null), "1 / 1");
    assert.match(aspectLabel("4:5"), /Instagram feed/);
});

test("the Instagram hint shows only for a shape other than 4:5 or 1:1", () => {
    assert.equal(instagramShapeHint(["instagram"], { width: 1024, height: 1792 }), true);
    assert.equal(instagramShapeHint(["instagram"], { width: 1792, height: 1024 }), true);
    assert.equal(instagramShapeHint(["instagram"], { width: 1003, height: 1254 }), false);
    assert.equal(instagramShapeHint(["instagram"], { width: 1024, height: 1024 }), false);
    assert.equal(instagramShapeHint(["facebook"], { width: 1024, height: 1792 }), false);
    assert.equal(instagramShapeHint(["instagram"], null), false);
});

test("no em or en dashes in any label", () => {
    for (const a of [...ASPECTS, "x"]) assert.doesNotMatch(aspectLabel(a), /[–—]/);
});
