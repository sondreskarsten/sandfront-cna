import { describe, expect, it } from "vitest";
import { render } from "svelte/server";
import LogPanel from "./LogPanel.svelte";
import { logPage, PAGE_SIZE, withEvents, withIllegal, type LogEntry } from "./log";

describe("the log panel's entries", () => {
  it("writes a clock header once for a run of events under the same clock", () => {
    let log: LogEntry[] = [];
    log = withEvents(log, "Game-Turn 1 · set-up", ["a placed", "b placed"]);
    log = withEvents(log, "Game-Turn 1 · set-up", ["c placed"]);
    expect(log).toEqual([
      { kind: "header", text: "Game-Turn 1 · set-up" },
      { kind: "event", text: "a placed" },
      { kind: "event", text: "b placed" },
      { kind: "event", text: "c placed" },
    ]);
  });

  it("writes a new header when the clock moves on, even after a refusal", () => {
    let log = withEvents([], "Game-Turn 1 · set-up", ["a placed"]);
    log = withIllegal(log, "Illegal (59.2): no");
    log = withEvents(log, "Game-Turn 1 · set-up", ["b placed"]);
    log = withEvents(log, "Game-Turn 1 · OpStage 1 · A · initiative", ["Axis declares itself Player A."]);
    expect(log.map((e) => e.kind)).toEqual(["header", "event", "illegal", "event", "header", "event"]);
    expect(log[4]).toEqual({ kind: "header", text: "Game-Turn 1 · OpStage 1 · A · initiative" });
  });

  it("writes no header for an empty batch", () => {
    expect(withEvents([], "x", [])).toEqual([]);
    const log = withIllegal([], "Declined");
    expect(withEvents(log, "x", [])).toBe(log);
  });

  it("pages back through every session row once, carrying the clock without changing history", () => {
    const first = withEvents([], "First clock", ["First event"]);
    const refused = withIllegal(first, "Declined");
    const log = withEvents(refused, "New clock", Array.from({ length: 10000 }, (_, i) => String(i)));
    const pages: LogEntry[][] = [];
    for (let end = log.length; end > 0;) {
      const page = logPage(log, end);
      expect(page.lines.length).toBeLessThanOrEqual(PAGE_SIZE);
      expect(page.clock).toBe(page.start ? log[3] : undefined);
      pages.unshift(page.lines);
      end = page.start;
    }
    expect(pages.flat()).toEqual(log);
    expect(first).toHaveLength(2);
    expect(logPage(log, 3 + PAGE_SIZE).clock).toBeUndefined();
  });

  it("keeps clocks local to each session, including a run of refusals", () => {
    let grouped = withEvents([], "Earlier session", ["Placed"]);
    let fresh: LogEntry[] = [];
    for (let i = 0; i <= PAGE_SIZE; i++) {
      grouped = withIllegal(grouped, "Declined");
      fresh = withIllegal(fresh, "Declined");
    }
    expect(logPage(grouped, grouped.length).clock).toBe(grouped[0]);
    expect(logPage(fresh, fresh.length).clock).toBeUndefined();
    expect(withEvents(fresh, "New session", ["Placed"]).at(-2)?.text).toBe("New session");
  });

  it("renders a bounded desktop page and exposes only the live three-line preview for Panorama", () => {
    const entries = withEvents([], "Set-up", ["Beyond the page", ...Array(PAGE_SIZE).fill("Placed"), "A", "B"]);
    const { body } = render(LogPanel, { props: { entries: withIllegal(entries, "C") } });
    expect(body.match(/<li\b/g)).toHaveLength(PAGE_SIZE + 1);
    expect(body).toContain("Set-up (continued)");
    expect(body).not.toContain("Beyond the page");
    expect(body).toContain("Older");
    expect(body).toContain("Newer");
    expect(body).toContain("Latest");
    expect(body).toContain('data-third-last="A"');
    expect(body).toContain('data-second-last="B"');
    expect(body).toContain('data-last="C"');
  });

  it("explains a fresh log without inventing a previous event for Panorama", () => {
    const { body } = render(LogPanel, { props: { entries: [] } });
    expect(body).toContain("Session log");
    expect(body).toContain("Continue campaign restores your position");
    expect(body).not.toContain("data-last=");
    expect(body).not.toContain("Older");
  });
});
