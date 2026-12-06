import assert from "node:assert/strict";
import test from "node:test";
import {
  fillSeries,
  formatDay,
  funnelStepRows,
  isEmptyAnalytics,
  labelStride,
  niceScale,
  peakDay,
  percent,
} from "./sites-analytics-logic";

const NOW = Date.UTC(2026, 2, 10, 15, 0, 0);

test("fillSeries makes a continuous calendar and keeps real values", () => {
  const filled = fillSeries(
    [
      { day: "2026-03-08", views: 4, optIns: 1 },
      { day: "2026-03-10", views: 2, optIns: 0 },
    ],
    3,
    NOW,
  );
  assert.deepEqual(
    filled.map((point) => point.day),
    ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"],
  );
  assert.deepEqual(
    filled.map((point) => point.views),
    [0, 4, 0, 2],
  );
});

test("fillSeries keeps days the API sent outside the computed range", () => {
  const filled = fillSeries(
    [{ day: "2026-03-01", views: 9, optIns: 0 }],
    2,
    NOW,
  );
  assert.equal(filled[0]?.day, "2026-03-01");
  assert.equal(filled.length, 4);
});

test("niceScale rounds up to a readable axis", () => {
  assert.deepEqual(niceScale(0), { max: 1, ticks: [0, 1] });
  assert.deepEqual(niceScale(7), { max: 8, ticks: [0, 2, 4, 6, 8] });
  assert.equal(niceScale(93).max, 100);
  assert.equal(niceScale(1234).max, 1500);
  assert.equal(niceScale(93).ticks.at(-1), niceScale(93).max);
});

test("labelStride thins labels for long ranges", () => {
  assert.equal(labelStride(8), 2);
  assert.equal(labelStride(7), 1);
  assert.equal(labelStride(91), 13);
});

test("percent never leaves 0..1 or divides by zero", () => {
  assert.equal(percent(1, 0), 0);
  assert.equal(percent(5, 2), 1);
  assert.equal(percent(1, 4), 0.25);
});

test("funnelStepRows computes reach and drop-off from page paths", () => {
  const steps = [
    { id: "a", name: "Landing", slug: "landing" },
    { id: "b", name: "Order", slug: "order" },
    { id: "c", name: "Thanks", slug: "thanks" },
  ];
  const rows = funnelStepRows(steps, [
    { path: "/s/ws/funnels/launch/landing", views: 200 },
    { path: "/landing/", views: 50 },
    { path: "/s/ws/funnels/launch/order", views: 100 },
    { path: "/s/ws/funnels/launch/thanks", views: 120 },
  ]);
  assert.equal(rows[0]?.views, 250);
  assert.equal(rows[0]?.ofPrevious, null);
  assert.equal(rows[1]?.ofFirst, 0.4);
  assert.equal(rows[1]?.dropped, 150);
  // More views than the previous step: clamp, never negative.
  assert.equal(rows[2]?.ofPrevious, 1);
  assert.equal(rows[2]?.dropped, 0);
});

test("funnelStepRows ignores slugs that only share a suffix", () => {
  const rows = funnelStepRows(
    [{ id: "a", name: "A", slug: "pay" }],
    [{ path: "/s/ws/funnels/f/prepay", views: 9 }],
  );
  assert.equal(rows[0]?.views, 0);
});

test("isEmptyAnalytics and peakDay", () => {
  assert.equal(isEmptyAnalytics({ pageViews: 0, optIns: 0, sales: 0 }), true);
  assert.equal(isEmptyAnalytics({ pageViews: 0, optIns: 1, sales: 0 }), false);
  assert.equal(peakDay([]), null);
  assert.equal(peakDay([{ day: "d", views: 0, optIns: 0 }]), null);
  assert.equal(
    peakDay([
      { day: "a", views: 1, optIns: 0 },
      { day: "b", views: 5, optIns: 0 },
    ])?.day,
    "b",
  );
});

test("formatDay formats UTC calendar days and tolerates junk", () => {
  assert.equal(formatDay("2026-03-08", "en"), "Mar 8");
  assert.equal(formatDay("not-a-day", "en"), "not-a-day");
});
