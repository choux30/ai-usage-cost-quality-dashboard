import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  ChartNoAxesColumn,
  ChartSpline,
  ListFilter,
  BookOpen,
  Wallet,
  Scale,
  CloudUpload,
  CircleHelp,
  Menu,
  ChevronDown,
  CalendarDays,
  Boxes,
  ChevronRight,
  KeyRound,
  Database,
  ArrowRight,
  X,
} from "lucide-react";
import {
  Data,
  Filter,
  Story,
  day,
  period,
  num,
  money,
  match,
  totals,
  load,
  offset,
  offline,
  key,
  uniq,
} from "./data";
import {
  Chart,
  Metrics,
  Breakdown,
  Notes,
  Modal,
  Quality,
  StoryPanel,
} from "./overview";
import {
  Events,
  BudgetView,
  Prices,
  Reconciliation,
  ImportView,
  Dates,
} from "./tools";
import D from "decimal.js";
const nav = [
  "Overview",
  "Breakdowns",
  "Trends",
  "Event explorer",
  "Price book",
  "Budgets",
  "Reconciliation",
  "Import",
];
const icons = [
  LayoutDashboard,
  ChartNoAxesColumn,
  ChartSpline,
  ListFilter,
  BookOpen,
  Wallet,
  Scale,
  CloudUpload,
];
function hash() {
  const h = new URLSearchParams(location.hash.slice(1));
  for (const k of ["start", "end"]) {
    const v = h.get(k);
    if (
      v &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)))
    )
      h.delete(k);
  }
  return h;
}
function App({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial),
    [route, setRoute] = useState(hash),
    [menu, toggle] = useState(false),
    [story, open] = useState<Story>(),
    [modal, show] = useState(""),
    [credential, C] = useState(""),
    [err, E] = useState("");
  const end = data.daily.at(-1)?.day || new Date().toISOString().slice(0, 10);
  const view = nav.find((v) => v === route.get("view")) || nav[0],
    index = nav.indexOf(view);
  const f: Filter = {
    start: offset(end, -27),
    end,
    ...Object.fromEntries(
      [...route].filter(
        ([k, v]) =>
          v &&
          [
            "start",
            "end",
            "application",
            "provider",
            "feature",
            "model",
            "id",
            "history",
            "status",
            "unpriced",
          ].includes(k),
      ),
    ),
  };
  const [draft, setDraft] = useState(f);
  useEffect(() => {
    const listener = () => setRoute(hash());
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  function go(v: string, filters?: Filter) {
    const next = filters || {
      start: f.start,
      end: f.end,
      application: f.application,
    };
    const h = new URLSearchParams({ view: v });
    for (const [k, val] of Object.entries(next)) if (val) h.set(k, val);
    location.hash = h.toString();
    setRoute(h);
    toggle(false);
    open(undefined);
    show("");
    if (v !== view) window.scrollTo(0, 0);
  }
  const reload = () =>
    load()
      .then((d) => {
        setData(d);
        E("");
        show("");
      })
      .catch((e) => {
        E(e.message);
        key("");
      });
  const span =
    1 + Math.round((Date.parse(f.end) - Date.parse(f.start)) / 86400000);
  const rows = data.daily.filter((r) => match(r, f)),
    s = totals(rows);
  const priorRows = data.daily.filter((r) =>
    match(r, { ...f, start: offset(f.start, -span), end: offset(f.start, -1) }),
  );
  const prior =
    uniq(priorRows.map((r) => r.day)).length === span
      ? totals(priorRows)
      : null;
  const notes = data.notes.filter(
    (n) =>
      n.day >= f.start &&
      n.day <= f.end &&
      (!f.application || n.application === f.application),
  );
  const ctx = { data, f, go, reload };
  const chart = { rows, go, notes, open };
  const budgets = data.budgets.filter(
    (b) =>
      b.month.startsWith(f.end.slice(0, 7)) &&
      (!f.application || b.application === f.application),
  );
  const allocated = budgets.reduce<D>((n, b) => n.plus(b.amount), new D(0));
  const previousEnd = offset(f.end.slice(0, 7) + "-01", -1);
  const previousMonth = previousEnd.slice(0, 7);
  const comparableDay =
    previousMonth +
    "-" +
    String(Math.min(+previousEnd.slice(-2), +f.end.slice(-2))).padStart(2, "0");
  const previousBudgets = data.budgets.filter(
    (b) =>
      b.month.startsWith(previousMonth) &&
      (!f.application || b.application === f.application),
  );
  const previousLimit = previousBudgets.reduce<D>(
    (n, b) => n.plus(b.amount),
    new D(0),
  );
  const previousUsed = data.daily
    .filter(
      (r) =>
        match(r, { ...f, start: previousMonth + "-01", end: comparableDay }) &&
        previousBudgets.some((b) => b.application === r.application),
    )
    .reduce((n, r) => n.plus(r.spend || 0), new D(0));
  const used = data.daily
    .filter(
      (r) =>
        match(r, { ...f, start: f.end.slice(0, 7) + "-01" }) &&
        budgets.some((b) => b.application === r.application),
    )
    .reduce((n, r) => n.plus(r.spend || 0), new D(0));
  const synthetic = data.seed !== "off";
  return (
    <>
      <a
        href="#main"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      {menu && (
        <button
          aria-label="Close menu"
          className="shade"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={menu ? "shown" : ""}>
        <div className="brand">
          <svg
            width="33"
            height="34"
            viewBox="0 0 34 34"
            fill="none"
            aria-hidden="true"
          >
            <path d="M2 19L12 4H22L12 19Z" fill="#7582ff" />
            <path d="M2 30L19 4H29L12 30Z" fill="#4355ee" />
            <path d="M16 30L26 15H34L24 30Z" fill="#6474ff" />
          </svg>
          Relay
          <button
            className="mobile icon"
            aria-label="Close navigation"
            onClick={() => toggle(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="Dashboard">
          {nav.map((v, i) => {
            const Icon = icons[i];
            return (
              <div key={v}>
                {[0, 4, 7].includes(i) && (
                  <h3>
                    {i === 0 ? "Analytics" : i === 4 ? "Management" : "Data"}
                  </h3>
                )}
                <button
                  aria-current={view === v ? "page" : undefined}
                  onClick={() => go(v)}
                >
                  <Icon />
                  {v}
                </button>
              </div>
            );
          })}
        </nav>
        <div className="sideEnd">
          <button className="help" onClick={() => show("About Relay")}>
            <CircleHelp size={18} />
            Metric guide
          </button>
          {!offline && (
            <button className="help" onClick={() => show("API access")}>
              <KeyRound size={18} />
              API access
            </button>
          )}
          <div className="db">
            <Database size={17} />
            <span>
              {offline ? "Demo workspace" : "Local workspace"}
              <small>{offline ? "Read only" : "API connected"}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <div className="flex">
            <button
              aria-label="Open navigation"
              className="icon mobile"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <span className="crumb">
              AI usage <ChevronRight size={14} />
            </span>
            <strong>{view}</strong>
          </div>
          <div className="flex">
            <span className="synthetic">
              <i />
              {synthetic
                ? data.imports.length
                  ? "Synthetic + imported"
                  : "Synthetic data"
                : "Usage records"}
            </span>
            <span className="currency">USD</span>
            <button
              className="icon"
              aria-label="About Relay"
              onClick={() => show("About Relay")}
            >
              <CircleHelp size={18} />
            </button>
          </div>
        </header>
        <main tabIndex={-1} id="main">
          <div className="row heading">
            <h1>{view}</h1>
            <div className="flex wrap">
              {index < 6 && (
                <>
                  <div className="select">
                    <Boxes size={16} />
                    <select
                      aria-label="Filter application"
                      value={f.application || ""}
                      onChange={(e) =>
                        go(view, { ...f, application: e.target.value })
                      }
                    >
                      <option value="">All applications</option>
                      {uniq(data.daily.map((r) => r.application))
                        .sort()
                        .map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                    </select>
                    <ChevronDown size={14} />
                  </div>
                  {view !== "Budgets" && (
                    <button
                      className="outline"
                      onClick={() => {
                        setDraft(f);
                        show("Date range");
                      }}
                    >
                      <CalendarDays size={16} />
                      {period(f)}
                      <ChevronDown size={14} />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {index < 3 && !rows.length ? (
            <section className="panel pad">
              No usage for this period. Choose another date range.
            </section>
          ) : (
            <>
              {index < 3 && !!s.unpriced && (
                <button
                  className="callout"
                  onClick={() =>
                    go("Event explorer", { ...f, unpriced: "true" })
                  }
                >
                  {num(s.unpriced)} unpriced events excluded. Inspect events →
                </button>
              )}
              {index === 0 && (
                <>
                  <Metrics {...{ s, f, go, prior, notes }} />
                  <div className="split">
                    <Chart {...chart} />
                    <Notes notes={notes} open={open} />
                  </div>
                  <Breakdown {...{ rows, go, f }} mini />
                  <section className="panel pad">
                    <div className="row">
                      <h2>Budget burn · {day(f.end)} month to date</h2>
                      <button className="link" onClick={() => go("Budgets")}>
                        Budgets <ArrowRight size={15} />
                      </button>
                    </div>
                    <p>
                      {allocated.gt(0)
                        ? used.div(allocated).times(100).toFixed(1) +
                          "% used · " +
                          money(used) +
                          " of " +
                          money(allocated) +
                          " across budgeted applications."
                        : "No budget for this month."}{" "}
                      {previousLimit.gt(0) &&
                        allocated.gt(0) &&
                        "Through " +
                          day(comparableDay) +
                          ", burn was " +
                          previousUsed
                            .div(previousLimit)
                            .times(100)
                            .toFixed(1) +
                          "%."}
                    </p>
                  </section>
                </>
              )}
              {index === 1 && (
                <>
                  <Breakdown {...{ rows, go, f }} />
                  <Quality s={s} />
                </>
              )}
              {index === 2 && (
                <>
                  <Chart {...chart} full />
                  <Quality s={s} />
                  <Notes notes={notes} open={open} />
                </>
              )}
              {index === 3 && <Events {...ctx} key={JSON.stringify(f)} />}
              {index === 4 && <Prices {...ctx} />}
              {index === 5 && <BudgetView {...ctx} />}
              {index === 6 && <Reconciliation {...ctx} />}
              {index === 7 && <ImportView {...ctx} />}
            </>
          )}
          <footer>
            {index === 0 && (
              <span>
                {prior
                  ? "Changes vs. " +
                    day(offset(f.start, -span)) +
                    " – " +
                    day(offset(f.start, -1), true) +
                    ". "
                  : "No complete prior period. "}
              </span>
            )}
            USD estimates · 6 decimals per event · Provider invoice controls.
            <br />
            Price book{" "}
            {index < 3
              ? s.versions || "N/A"
              : uniq(data.book.map((r) => r.version)).join(" + ")}{" "}
            · Engine {data.engine} · Seed {data.seed} · UTC
          </footer>
        </main>
      </div>
      {story && (
        <Modal title={story.name} close={() => open(undefined)}>
          <StoryPanel n={story} go={go} />
        </Modal>
      )}
      {modal && (
        <Modal title={modal} close={() => show("")}>
          {modal === "Date range" ? (
            <>
              <p>Through the last recorded day or a custom UTC range.</p>
              <div className="flex wrap">
                {[7, 14, 28, 90].map((n) => (
                  <button
                    key={n}
                    className="outline"
                    onClick={() =>
                      go(view, { ...f, start: offset(end, 1 - n), end })
                    }
                  >
                    {n} days
                  </button>
                ))}
              </div>
              <div className="space">
                <Dates f={draft} set={setDraft} />
              </div>
              <button
                className="primary"
                disabled={!draft.start || !draft.end || draft.start > draft.end}
                onClick={() => go(view, draft)}
              >
                Apply dates
              </button>
            </>
          ) : modal === "API access" ? (
            <>
              <p>
                Keys stay in memory until refresh. Leave blank to return to
                reader access.
              </p>
              <label>
                API key
                <input
                  type="password"
                  value={credential}
                  onChange={(e) => C(e.target.value)}
                />
              </label>
              <button
                className="primary space"
                onClick={() => {
                  key(credential);
                  C("");
                  reload();
                }}
              >
                Connect
              </button>
              <p role="alert">{err}</p>
            </>
          ) : (
            <>
              <p>
                Relay estimates AI usage costs. The demo uses synthetic records
                and illustrative prices. The provider invoice controls.
              </p>
              <h3>What counts as success?</h3>
              <p>
                Each task is counted once per UTC day, application, feature,
                provider and model. Its final event must be successful.
                Abstentions and final errors count as unsuccessful.
              </p>
              <h3>How much did it cost?</h3>
              <p>
                All attempts, including retries, contribute to spend. Cost per
                success divides this spend by completed successes. Missing task
                IDs, no successes or incomplete pricing make it unavailable.
              </p>
              <h3>How is quality measured?</h3>
              <p>
                Eval pass rate divides passed cases by cases tested. Evals are
                separate from task status. Open Trends for coverage,
                abstentions, errors, ratings and latency.
              </p>
              <p>
                Changes use the preceding window of equal length. Each metric
                opens its calculation. Select a change or a chart marker to
                explore its evidence.
              </p>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
load()
  .then((initial) => root.render(<App initial={initial} />))
  .catch((e) =>
    root.render(
      <main>
        <h1>Relay</h1>
        <p>{String(e)}</p>
        <p>
          Open the standalone file in a current browser, or verify the API and
          reader configuration.
        </p>
      </main>,
    ),
  );
