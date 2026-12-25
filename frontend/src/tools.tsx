import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Check,
} from "lucide-react";
import D from "decimal.js";
import Papa from "papaparse";
import {
  api,
  comparison,
  Data,
  day,
  dims,
  Filter,
  localEvents,
  match,
  money,
  num,
  offline,
  pct,
  period,
  Row,
  totals,
  uniq,
  unpack,
} from "./data";
import { Grid, Modal, Go } from "./overview";
export type Context = { data: Data; f: Filter; go: Go; reload: () => void };
export function Dates({ f, set }: { f: Filter; set: (f: Filter) => void }) {
  return (
    <div className="flex wrap">
      {(["start", "end"] as const).map((k) => (
        <label key={k}>
          {k === "start" ? "From" : "Through"}
          <input
            type="date"
            value={f[k]}
            onChange={(e) => set({ ...f, [k]: e.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
export function Events({ data, f, go }: Context) {
  const [page, setPage] = useState(1),
    [selected, select] = useState<Row>(),
    [result, set] = useState<{ rows: Row[]; total: number }>({
      rows: [],
      total: 0,
    }),
    [err, error] = useState("");
  const limit = 15;
  const update = (change: Row) => {
    setPage(1);
    go("Event explorer", { ...f, ...change });
  };
  useEffect(() => {
    let active = true;
    error("");
    const query = new URLSearchParams({
      ...f,
      page: String(page),
      limit: String(limit),
    });
    if (offline) {
      const all = localEvents(data, f);
      set({
        total: all.length,
        rows: all
          .slice((page - 1) * limit, page * limit)
          .map((r) => unpack(data, r)),
      });
    } else
      api<typeof result>("/events?" + query)
        .then((r) => active && set(r))
        .catch((e) => active && error(e.message));
    return () => {
      active = false;
    };
  }, [JSON.stringify(f), page]);
  return (
    <section className="panel pad">
      <div className="flex wrap">
        {(["feature", "provider", "model", "status"] as const).map((k) => (
          <label key={k}>
            {k}
            <select
              value={f[k] || ""}
              onChange={(e) => update({ [k]: e.target.value })}
            >
              <option value="">All</option>
              {(k === "status"
                ? ["success", "abstained", "error"]
                : uniq(data.daily.map((r) => r[k]))
              ).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={!!f.unpriced}
            onChange={(e) =>
              update({ unpriced: e.target.checked ? "true" : "" })
            }
          />{" "}
          Unpriced only
        </label>
        {!offline && (
          <label>
            <input
              type="checkbox"
              checked={!!f.history}
              onChange={(e) =>
                update({ history: e.target.checked ? "true" : "" })
              }
            />{" "}
            Include superseded
          </label>
        )}
        <button
          className="link"
          onClick={() => {
            setPage(1);
            go("Event explorer", { start: f.start, end: f.end });
          }}
        >
          Clear filters
        </button>
      </div>
      <div className="row space">
        <h2>{num(result.total)} events</h2>
        <div className="flex">
          <button
            aria-label="Previous page"
            className="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          {page} / {Math.max(1, Math.ceil(result.total / limit))}
          <button
            aria-label="Next page"
            className="outline"
            disabled={page * limit >= result.total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      {err && <p role="alert">{err}</p>}
      <Grid
        heads={[
          "Event ID",
          "Time (UTC)",
          "Application",
          "Feature",
          "Model",
          "Status",
          "Requests",
          "Cost",
          "Book",
        ]}
      >
        {result.rows.map((e) => (
          <tr key={e.id}>
            <td>
              <button className="link" onClick={() => select(e)}>
                {e.id}
              </button>
            </td>
            <td>
              {day(e.occurred_at)} · {e.occurred_at.slice(11, 19)}
            </td>
            <td>{e.application}</td>
            <td>{e.feature}</td>
            <td>{e.model}</td>
            <td>{e.replaced_by ? "Superseded" : e.status}</td>
            <td>{e.request_count}</td>
            <td>{e.cost == null ? "Unpriced" : money(e.cost, 6)}</td>
            <td>{e.version || "N/A"}</td>
          </tr>
        ))}
      </Grid>
      <p>
        Open an event ID for tokens, task ID and pricing details.{" "}
        {f.id && "Filtered to " + f.id}
      </p>
      {selected && (
        <Modal title={"Event " + selected.id} close={() => select(undefined)}>
          <dl>
            {Object.entries(selected)
              .filter(([k, v]) => k !== "id" && v != null)
              .map(([k, v]) => (
                <div className="row" key={k}>
                  <dt>{k.replaceAll("_", " ")}</dt>
                  <dd>
                    {["supersedes", "replaced_by"].includes(k) ? (
                      <button
                        className="link"
                        onClick={() => {
                          select(undefined);
                          setPage(1);
                          go("Event explorer", {
                            start: "0001-01-01",
                            end: "9999-12-31",
                            history: "true",
                            id: v,
                          });
                        }}
                      >
                        {v}
                      </button>
                    ) : (
                      String(v)
                    )}
                  </dd>
                </div>
              ))}
          </dl>
        </Modal>
      )}
    </section>
  );
}
export function Prices({ data, f }: Context) {
  const versions = uniq(data.book.map((r) => r.version));
  const [a, A] = useState(versions[0]),
    [b, B] = useState(versions.at(-1)!),
    [result, set] = useState<Row[]>([]),
    [error, err] = useState("");
  useEffect(() => {
    set([]);
  }, [a, b, JSON.stringify(f)]);
  async function run() {
    try {
      err("");
      const versions = [a, b];
      set(
        offline
          ? comparison(data, f, versions)
          : await api("/reprice", { ...f, versions }),
      );
    } catch (e) {
      err(String(e));
    }
  }
  return (
    <>
      <section className="panel pad">
        <h2>Compare historical prices</h2>
        <p>
          {period(f)} · {f.application || "All applications"}. Both versions
          price the same events. Stored costs stay unchanged.
        </p>
        <div className="flex wrap">
          {[a, b].map((v, i) => (
            <label key={i}>
              Version {i ? "B" : "A"}
              <select value={v} onChange={(e) => (i ? B : A)(e.target.value)}>
                {versions.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          ))}
          <button className="primary" disabled={!a || a === b} onClick={run}>
            Compare prices <ArrowRight size={16} />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {!!result.length && (
          <div className="stats" role="status">
            {result.map((r) => (
              <div key={r.version}>
                Comparison · {r.version}
                <b>{money(r.spend, 4)}</b>
                {r.unpriced} unpriced
              </div>
            ))}
            <div>
              Difference
              <b>
                {result.every((r) => r.spend != null && r.unpriced === 0)
                  ? money(new D(result[1].spend).minus(result[0].spend), 4)
                  : "N/A"}
              </b>
            </div>
          </div>
        )}
      </section>
      {versions
        .slice()
        .reverse()
        .map((v) => {
          const rows = data.book.filter((r) => r.version === v),
            r = rows[0];
          return (
            <section className="panel pad" key={v}>
              <h2>Price book {v} · USD</h2>
              <p>
                Effective {day(r.effective_from, true)}{" "}
                {r.effective_to
                  ? "until " + day(r.effective_to, true) + " (exclusive)"
                  : "onward"}
              </p>
              <Grid
                heads={[
                  "Provider · " + v,
                  "Model",
                  "Token unit",
                  "Input",
                  "Cached",
                  "Output",
                  "Source",
                  "Accessed",
                  "Review by",
                ]}
              >
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.provider}</td>
                    <td>{r.model}</td>
                    <td>{num(r.unit)}</td>
                    <td>{new D(r.input_rate).toString()}</td>
                    <td>
                      {r.cached_rate == null
                        ? "Input rate"
                        : new D(r.cached_rate).toString()}
                    </td>
                    <td>{new D(r.output_rate).toString()}</td>
                    <td>
                      {r.url.startsWith("https:") ? (
                        <a href={r.url}>{r.title}</a>
                      ) : (
                        r.title
                      )}
                    </td>
                    <td>{r.accessed}</td>
                    <td>{r.review_by}</td>
                  </tr>
                ))}
              </Grid>
            </section>
          );
        })}
    </>
  );
}
export function BudgetView({ data, f, reload, go }: Context) {
  const [month, M] = useState(f.end.slice(0, 7)),
    [msg, set] = useState(""),
    [amount, A] = useState(""),
    [app, P] = useState(f.application || data.daily[0]?.application || "");
  const rows = data.budgets.filter(
    (b) =>
      b.month.startsWith(month) &&
      (!f.application || b.application === f.application),
  );
  const alerts = data.alerts.filter((a) =>
    rows.some((b) => b.id === a.budget_id),
  );
  async function write(path: string, body: Row) {
    try {
      await api(path, body);
      set("Saved");
      reload();
    } catch (e) {
      set(String(e));
    }
  }
  return (
    <>
      <section className="panel pad">
        <div className="row">
          <h2>Monthly budgets</h2>
          <input
            aria-label="Budget month"
            type="month"
            value={month}
            onChange={(e) => M(e.target.value)}
          />
        </div>
        <p>
          Projected spend uses the daily average through the last recorded day
          multiplied by calendar days in the month.
        </p>
        <Grid
          heads={[
            "Application",
            "Through",
            "Spend",
            "Budget",
            "Burn",
            "Projected",
            "Book",
            "Excluded",
          ]}
        >
          {rows.map((b) => (
            <tr key={b.id}>
              <td>
                <button
                  className="link"
                  onClick={() =>
                    go("Event explorer", {
                      start: b.month,
                      end: b.asof,
                      application: b.application,
                    })
                  }
                >
                  {b.application}
                </button>
              </td>
              <td>{b.asof}</td>
              <td>{money(b.spent)}</td>
              <td>{money(b.amount)}</td>
              <td>{Number(b.burn).toFixed(1)}%</td>
              <td>{money(b.projected)}</td>
              <td>{b.versions.join(" + ")}</td>
              <td>{b.unpriced}</td>
            </tr>
          ))}
        </Grid>
        {!rows.length && <p>No budgets set for this selection.</p>}
        {!offline && (
          <form
            className="flex wrap space"
            onSubmit={(e) => {
              e.preventDefault();
              write("/budgets", {
                application: app,
                amount,
                month: month + "-01",
              });
            }}
          >
            <label>
              Application
              <input value={app} required onChange={(e) => P(e.target.value)} />
            </label>
            <label>
              Monthly USD
              <input
                type="number"
                required
                min=".01"
                step=".01"
                value={amount}
                onChange={(e) => A(e.target.value)}
              />
            </label>
            <button className="primary">Set budget</button>
          </form>
        )}
      </section>
      <section className="panel pad">
        <h2>Threshold alerts</h2>
        <p>
          Recorded once per threshold and budget version. No email or text is
          sent.
        </p>
        {alerts.map((a) => (
          <div key={a.id} className="row alert">
            <strong>
              {rows.find((b) => b.id === a.budget_id)?.application}
            </strong>
            <span>
              {a.threshold}% crossed · {Number(a.burn).toFixed(1)}% observed
            </span>
            {a.acknowledged_at ? (
              <span>Acknowledged</span>
            ) : (
              <button
                className="outline"
                disabled={offline}
                onClick={() => write("/alerts/" + a.id + "/acknowledge", {})}
              >
                Acknowledge
              </button>
            )}
          </div>
        ))}
        {!alerts.length && <p>No alerts for this month.</p>}
        <p role="status">{msg}</p>
      </section>
    </>
  );
}
export function Reconciliation({ data, reload, go }: Context) {
  const seed = data.invoices.find((i) => i.id === 1 && data.seed !== "off");
  const [f, F] = useState<Filter>({
    start: seed?.period_start || "2026-10-01",
    end: seed?.period_end || "2026-10-31",
    provider: seed?.provider || data.daily[0]?.provider,
  });
  const [amt, A] = useState(seed ? new D(seed.invoice).toFixed(2) : ""),
    [msg, M] = useState("");
  const s = totals(data.daily.filter((r) => match(r, f))),
    gap = s.spend && amt !== "" ? new D(amt).minus(s.spend) : null;
  const planted =
    seed &&
    seed.provider === f.provider &&
    seed.period_start === f.start &&
    seed.period_end === f.end &&
    amt &&
    new D(amt).eq(new D(seed.invoice).toFixed(2)) &&
    s.spend?.eq(seed.estimate);
  return (
    <>
      <section className="panel pad">
        <h2>Compare a provider invoice</h2>
        <p>
          The provider invoice controls. Enter its total in USD to calculate the
          difference.
        </p>
        <div className="flex wrap">
          <label>
            Provider
            <select
              value={f.provider}
              onChange={(e) => F({ ...f, provider: e.target.value })}
            >
              {uniq(data.daily.map((r) => r.provider)).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Dates f={f} set={F} />
          <label>
            Invoice total
            <input
              min="0"
              type="number"
              step=".01"
              value={amt}
              onChange={(e) => A(e.target.value)}
            />
          </label>
        </div>
        <div className="stats">
          <div>
            Estimated · {s.versions}
            <b>{money(s.spend)}</b>
            {s.unpriced} unpriced
          </div>
          <div>
            Invoice<b>{amt ? money(amt) : "N/A"}</b>
          </div>
          <div>
            Invoice less estimate<b>{money(gap)}</b>
            {gap && +amt > 0
              ? gap.div(amt).times(100).toFixed(2) + "% of invoice"
              : "Percentage unavailable"}
          </div>
        </div>
        {planted && (
          <p className="callout">
            The synthetic invoice adds $3 for an unpriced model and applies a
            $10 credit. The net difference is −$7 before display rounding.
          </p>
        )}
        <p>
          Check unpriced models, credits, taxes and missing imports in that
          order. Then compare rounding policies.
        </p>
        <div className="flex wrap">
          <button
            className="outline"
            onClick={() =>
              go("Event explorer", { ...f, unpriced: s.unpriced ? "true" : "" })
            }
          >
            {s.unpriced ? "Inspect unpriced events" : "Inspect usage"}{" "}
            <ArrowRight size={16} />
          </button>
          {!offline && (
            <button
              className="primary"
              disabled={!gap}
              onClick={async () => {
                try {
                  await api("/reconciliations", {
                    ...f,
                    invoice: amt,
                    save: true,
                  });
                  M("Saved");
                  reload();
                } catch (e) {
                  M(String(e));
                }
              }}
            >
              Save comparison
            </button>
          )}
          <span role="status">{msg}</span>
        </div>
      </section>
      <section className="panel pad">
        <h2>Saved comparisons</h2>
        <Grid
          heads={[
            "Provider",
            "From",
            "Through",
            "Invoice",
            "Estimate",
            "Difference",
            "Book",
          ]}
        >
          {data.invoices.map((i) => (
            <tr key={i.id}>
              <td>{i.provider}</td>
              <td>{i.period_start}</td>
              <td>{i.period_end}</td>
              <td>{money(i.invoice)}</td>
              <td>{money(i.estimate)}</td>
              <td>{money(i.gap)}</td>
              <td>{i.versions.join(", ")}</td>
            </tr>
          ))}
        </Grid>
      </section>
    </>
  );
}
const usage =
  "id occurred_at application feature provider model input_tokens output_tokens status task_id latency_ms request_count cached_input_tokens supersedes".split(
    " ",
  );
const quality =
  "id application feature provider model day metric numerator denominator source".split(
    " ",
  );
export function ImportView({ data, reload }: Context) {
  const [kind, K] = useState("usage"),
    [text, T] = useState(""),
    [rows, R] = useState<Row[]>([]),
    [mapping, M] = useState<Record<string, string>>({}),
    [error, E] = useState(""),
    [report, S] = useState<Row>();
  const fields = kind === "usage" ? usage : quality;
  const headers = Object.keys(rows[0] || {});
  function reset(t: string) {
    T(t);
    R([]);
    E("");
    S(undefined);
  }
  function read() {
    try {
      const raw = text.trim();
      const csv = raw.startsWith("[")
        ? null
        : Papa.parse<Row>(raw, { header: true, skipEmptyLines: "greedy" });
      if (csv?.errors.length) throw Error(csv.errors[0].message);
      const list: Row[] = csv ? csv.data : JSON.parse(raw);
      if (
        !Array.isArray(list) ||
        !list.length ||
        list.length > 5000 ||
        list.some((r) => r == null || typeof r !== "object" || Array.isArray(r))
      )
        throw Error("Use 1 to 5,000 records.");
      const keys = Object.keys(list[0]);
      M(Object.fromEntries(fields.map((k) => [k, keys.includes(k) ? k : ""])));
      R(list);
      E("");
      S(undefined);
    } catch (e) {
      E(String(e));
    }
  }
  async function run(commit: boolean) {
    try {
      const map = Object.fromEntries(
        Object.entries(mapping).filter(([k, v]) => v),
      );
      const required = fields.slice(0, kind === "usage" ? 9 : 10);
      const missing = required.filter((k) => !map[k]);
      if (missing.length)
        throw Error("Unmapped required fields: " + missing.join(", "));
      const clean = rows.map((r) =>
        Object.fromEntries(Object.values(map).map((v) => [v, r[v]])),
      );
      if (offline) {
        const seen = new Set(data.events!.map((r) => r[0])),
          issues: Row[] = [];
        let duplicates = 0;
        clean.forEach((r, i) => {
          const v = (k: string) => r[map[k]];
          let reason = required.some((k) => v(k) == null || v(k) === "")
            ? "Required value missing"
            : "";
          if (
            !reason &&
            kind === "usage" &&
            (!["success", "abstained", "error"].includes(v("status")) ||
              !Number.isFinite(Date.parse(v("occurred_at"))) ||
              ["input_tokens", "output_tokens"].some(
                (k) => !/^\d+$/.test(v(k)),
              ) ||
              +v("cached_input_tokens") > +v("input_tokens"))
          )
            reason = "Invalid date, status or tokens";
          if (!reason && kind === "quality" && !(+v("denominator") > 0))
            reason = "Positive denominator required";
          if (reason) issues.push({ row: i + 1, reason });
          else if (seen.has(v("id"))) duplicates++;
          else seen.add(v("id"));
        });
        S({
          accepted: rows.length - duplicates - issues.length,
          issues,
          rejected: issues.length,
          duplicates,
        });
        E("");
        return;
      }
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([kind, clean, map])),
      );
      const key = Array.from(new Uint8Array(hash), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("");
      S(
        await api("/imports", { key, kind, rows: clean, mapping: map, commit }),
      );
      E("");
      if (commit) reload();
    } catch (e) {
      E(String(e));
    }
  }
  return (
    <>
      <section className="panel pad">
        <h2>Import records</h2>
        <p>
          Use synthetic metadata only. Omit prompts, responses and identifiers
          for people. Unmapped fields stay in your browser.
        </p>
        <div className="flex wrap">
          <select
            aria-label="Record type"
            value={kind}
            onChange={(e) => {
              K(e.target.value);
              reset("");
            }}
          >
            <option value="usage">Usage events</option>
            <option value="quality">Quality records</option>
          </select>
          <input
            type="file"
            aria-label="Upload CSV or JSON"
            accept=".csv,.json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) reset(await file.text());
            }}
          />
          <button
            className="link"
            onClick={() =>
              reset(
                kind === "usage"
                  ? usage.slice(0, 10).join(",") +
                      "\nEX001,2026-12-20T10:00:00Z,Notice Explainer,Explanations,Northstar,Atlas Large,1000,200,success,TX001"
                  : quality.join(",") +
                      "\nQX001,Notice Explainer,Explanations,Northstar,Atlas Large,2026-12-20,eval_pass_rate,95,100,Example",
              )
            }
          >
            Use example
          </button>
        </div>
        <textarea
          aria-label="Paste CSV or JSON"
          value={text}
          onChange={(e) => reset(e.target.value)}
          placeholder="Paste CSV or a JSON array here"
        />
        <button className="primary" disabled={!text} onClick={read}>
          <FileUp size={16} />
          Map columns
        </button>
        {!!rows.length && (
          <>
            <h3>Source columns for {rows.length} rows</h3>
            <div className="maps">
              {fields.map((k, i) => (
                <label key={k}>
                  {k}
                  {kind === "quality" || i < 9 ? " *" : ""}
                  <select
                    value={mapping[k]}
                    onChange={(e) => {
                      M({ ...mapping, [k]: e.target.value });
                      S(undefined);
                    }}
                  >
                    <option value="">Skip</option>
                    {headers.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="flex wrap">
              <button className="outline" onClick={() => run(false)}>
                Validate rows
              </button>
              {report && !offline && (
                <button
                  className="primary"
                  disabled={report.committed || !report.accepted}
                  onClick={() => run(true)}
                >
                  <Check size={16} />
                  Commit accepted rows
                </button>
              )}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {report && (
          <div role="status">
            <p className="callout">
              {report.committed
                ? "Committed"
                : offline
                  ? "Local precheck"
                  : "Preview"}{" "}
              · {report.accepted} accepted · {report.duplicates} duplicates ·{" "}
              {report.rejected} rejected
            </p>
            {report.issues.map((r: Row) => (
              <p key={r.row}>
                Row {r.row} · {r.reason}
              </p>
            ))}
          </div>
        )}
        <p>
          {offline
            ? "This read-only demo checks basic fields locally. Full validation and saving require the API and a writer key."
            : "Preview and commit both require a writer key."}
        </p>
      </section>
      <section className="panel pad">
        <h2>Import history</h2>
        {!data.imports.length ? (
          <p>No imports yet.</p>
        ) : (
          <Grid
            heads={["Date", "Source", "Accepted", "Duplicates", "Rejected"]}
          >
            {data.imports.map((i) => (
              <tr key={i.id}>
                <td>{day(i.created_at)}</td>
                <td>{i.source}</td>
                <td>{i.report.accepted}</td>
                <td>{i.report.duplicates}</td>
                <td>{i.report.rejected}</td>
              </tr>
            ))}
          </Grid>
        )}
      </section>
    </>
  );
}
