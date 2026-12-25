import D from "decimal.js";
D.set({ precision: 48 });
declare const READER: string, API: string;
export type Row = Record<string, any>;
export type Dim = "application" | "feature" | "model" | "provider";
export type Filter = {
  start: string;
  end: string;
  application?: string;
  model?: string;
  feature?: string;
  provider?: string;
  status?: string;
  unpriced?: string;
  history?: string;
  id?: string;
};
export type Daily = Record<Dim, string> & {
  day: string;
  spend: string | null;
  version: string | null;
  quality: Record<string, [number, number]> | null;
  latencies: number[] | null;
  events: number;
  successes: number;
  tasks: number;
  unpriced: number;
  unknown: number;
  abstentions: number;
  requests: number;
  tokens: number;
  errors: number;
};
export type Story = {
  name: string;
  application: string;
  feature: string;
  day: string;
  end: string;
  before: Row;
  after: Row;
  delta: Record<string, string>;
};
export type Data = {
  daily: Daily[];
  book: Row[];
  notes: Story[];
  budgets: Row[];
  invoices: Row[];
  alerts: Row[];
  imports: Row[];
  events?: any[][];
  keys?: string[];
  seed: string;
  engine: string;
};
const fixture = document.getElementById("fixture")!.textContent!;
export const offline = !!fixture;
let userKey = "";
export function key(s: string) {
  userKey = s;
}
export async function api<T = Row>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    headers: {
      "X-API-Key": userKey || READER,
      "Content-Type": "application/json",
    },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.detail || "Request failed");
  return result;
}
export async function load(): Promise<Data> {
  if (!offline) return api<Data>("/snapshot");
  const bytes = Uint8Array.from(atob(fixture), (c) => c.charCodeAt(0));
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
export const dims: Dim[] = ["application", "feature", "provider", "model"];
export const uniq = (values: string[]) => [...new Set(values)];
export const num = (n: number) => n.toLocaleString("en-US");
export const money = (n: any, d = 2) =>
  n == null
    ? "N/A"
    : (new D(n).isNegative() ? "−" : "") +
      "$" +
      new D(n)
        .abs()
        .toFixed(d)
        .replace(/\B(?=(\d{3})+\.)/g, ",");
export const pct = (a: number | null, b = 1) =>
  b && a != null ? ((100 * a) / b).toFixed(1) + "%" : "N/A";
export const day = (s: string, year = false) =>
  new Date(s.slice(0, 10) + "T12:00Z").toLocaleString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
  });
export const offset = (s: string, n: number) =>
  new Date(Date.parse(s.slice(0, 10)) + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const period = (f: Filter) => day(f.start) + " – " + day(f.end, true);
export const match = (r: Row, f: Filter) =>
  r.day >= f.start &&
  r.day <= f.end &&
  dims.every((k) => !f[k] || r[k] === f[k]);
export function totals(rows: Daily[]) {
  const sum = (k: keyof Daily) =>
    rows.reduce((n, r) => n + Number(r[k] || 0), 0);
  const events = sum("events"),
    tasks = sum("tasks"),
    successes = sum("successes"),
    unknown = sum("unknown"),
    unpriced = sum("unpriced");
  const spend =
    events > unpriced
      ? rows.reduce((n, r) => n.plus(r.spend || 0), new D(0))
      : null;
  const rate = tasks && !unknown ? successes / tasks : null;
  const unit =
    successes && spend && !unknown && !unpriced ? spend.div(successes) : null;
  const versions = uniq(rows.flatMap((r) => (r.version ? [r.version] : [])))
    .sort()
    .join(" + ");
  const q = (k: string) =>
    rows.reduce(
      ([n, d], r) => {
        const [a, b] = r.quality?.[k] || [0, 0];
        return [n + a, d + b];
      },
      [0, 0],
    );
  const [passed, cases] = q("eval_pass_rate");
  const latency = rows.flatMap((r) => r.latencies || []).sort((a, b) => a - b);
  return {
    events,
    spend,
    successes,
    tasks,
    unknown,
    unpriced,
    rate,
    unit,
    versions,
    passed,
    cases,
    evalRate: cases ? passed / cases : null,
    tokens: sum("tokens"),
    requests: sum("requests"),
    errors: sum("errors"),
    abstentions: sum("abstentions"),
    q,
    p50: latency[Math.ceil(latency.length * 0.5) - 1],
    p95: latency[Math.ceil(latency.length * 0.95) - 1],
    n: latency.length,
  };
}
export type Stats = ReturnType<typeof totals>;
export function series(rows: Daily[]) {
  return uniq(rows.map((r) => r.day))
    .sort()
    .map((day) => ({ day, ...totals(rows.filter((r) => r.day === day)) }));
}
export function localEvents(data: Data, f: Filter) {
  const cols = data.keys!,
    get = (r: any[], k: string) => r[cols.indexOf(k)];
  return data.events!.filter((r) => {
    const d = get(r, "occurred_at").slice(0, 10);
    return (
      d >= f.start &&
      d <= f.end &&
      [...dims, "status", "id"].every(
        (k) => !f[k as keyof Filter] || get(r, k) === f[k as keyof Filter],
      ) &&
      (!f.unpriced || get(r, "cost") == null)
    );
  });
}
export function unpack(data: Data, r: any[]): Row {
  return Object.fromEntries(data.keys!.map((k, i) => [k, r[i]]));
}
export function comparison(data: Data, f: Filter, versions: string[]) {
  const rows = localEvents(data, f);
  return versions.map((version) => {
    let spend = new D(0),
      unpriced = 0;
    for (const raw of rows) {
      const e = unpack(data, raw);
      const r = data.book.find(
        (b) =>
          b.version === version &&
          b.provider === e.provider &&
          b.model === e.model,
      );
      if (!r) {
        unpriced++;
        continue;
      }
      const cached = e.cached_input_tokens || 0;
      spend = spend.plus(
        new D(r.input_rate)
          .times(e.input_tokens - cached)
          .plus(new D(r.cached_rate ?? r.input_rate).times(cached))
          .plus(new D(r.output_rate).times(e.output_tokens))
          .div(r.unit)
          .toDP(6),
      );
    }
    return { version, spend: rows.length > unpriced ? spend : null, unpriced };
  });
}
