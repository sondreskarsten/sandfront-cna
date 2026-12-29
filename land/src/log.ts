// The log panel's entries (spec, *Log*): event lines grouped under clock
// headers, and the engine's refusals in red, which are not part of the
// game log. Pure functions over an array; the app holds the array.

export type LogEntry = { kind: "header"; text: string } | { kind: "event"; text: string } | { kind: "illegal"; text: string };

// Entries are immutable. Remember their heading so a long stretch under one
// clock needn't be scanned on each update. Walkthrough lines can be ungrouped.
const clocks = new WeakMap<LogEntry, LogEntry | undefined>();
function clockBefore(log: readonly LogEntry[], end: number) {
  for (let i = end - 1; i >= 0; i--) {
    const entry = log[i];
    if (entry.kind === "header") return entry;
    if (clocks.has(entry)) return clocks.get(entry);
  }
}

/** Appends event lines under `header`, which is written only when it differs from the last header. */
export function withEvents(log: LogEntry[], header: string, lines: string[]): LogEntry[] {
  if (lines.length === 0) return log;
  const batch: LogEntry[] = [];
  let clock = clockBefore(log, log.length);
  if (clock?.text !== header) {
    clock = { kind: "header", text: header };
    batch.push(clock);
  }
  for (const text of lines) {
    const entry: LogEntry = { kind: "event", text };
    clocks.set(entry, clock);
    batch.push(entry);
  }
  return log.concat(batch);
}

export function withIllegal(log: readonly LogEntry[], text: string): LogEntry[] {
  const entry: LogEntry = { kind: "illegal", text };
  clocks.set(entry, clockBefore(log, log.length));
  return log.concat(entry);
}

// Page from the newest end, carrying the clock across a page break without
// inserting a duplicate header into the shared session record.
export const PAGE_SIZE = 120;
export function logPage(log: readonly LogEntry[], end: number) {
  const start = Math.max(0, end - PAGE_SIZE);
  const clock = start > 0 && log[start].kind !== "header" ? clockBefore(log, start) : undefined;
  return { start, clock, lines: log.slice(start, end) };
}
