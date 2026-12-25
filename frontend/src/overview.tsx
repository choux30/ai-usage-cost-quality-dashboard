import { useState, useRef, useEffect, ReactNode } from "react";
import {
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  ArrowRightLeft,
  RotateCcw,
  TrendingUp,
  Tag,
  ChevronRight,
  ChartSpline,
  Table2,
  CircleHelp,
  X,
  ScrollText,
  Headphones,
  HeartHandshake,
  Boxes,
  Expand,
  Activity,
} from "lucide-react";
import {
  Data,
  Stats,
  Row,
  Daily,
  Story,
  Filter,
  Dim,
  day,
  period,
  num,
  money,
  pct,
  totals,
  offset,
  uniq,
  series,
  dims,
} from "./data";
import D from "decimal.js";
export type Go = (view: string, f?: Filter) => void;
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Grid({
  heads,
  children,
}: {
  heads: string[];
  children: ReactNode;
}) {
  return (
    <div
      className="scroll"
      tabIndex={0}
      role="region"
      aria-label={heads[0] + " table"}
    >
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Badge({ name }: { name: string }) {
  const [Icon, color] =
    name === "Notice Explainer"
      ? [ScrollText, "blue"]
      : name === "Support Copilot"
        ? [Headphones, "purple"]
        : name === "Benefits Navigator"
          ? [HeartHandshake, "green"]
          : [Boxes, "blue"];
  return (
    <span className={"tile " + color}>
      <Icon size={17} />
    </span>
  );
}
function storyType(n: Story) {
  if (n.name.includes("Retry"))
    return {
      Icon: RotateCcw,
      color: "orange",
      title: "Retry surge",
      desc: n.after.errors + " failed requests on " + day(n.day),
    };
  if (n.name.includes("model") || n.name.includes("Model"))
    return {
      Icon: ArrowRightLeft,
      color: "purple",
      title: "Model switch",
      desc: n.after.model + " replaced " + n.before.model,
    };
  if (n.name.includes("rice"))
    return {
      Icon: Tag,
      color: "blue",
      title: "Price change",
      desc: n.after.model + " rates changed",
    };
  return {
    Icon: TrendingUp,
    color: "green",
    title: n.name,
    desc: num(n.after.tasks) + " tasks, up from " + num(n.before.tasks),
  };
}
export function StoryPanel({ n, go }: { n: Story; go: Go }) {
  const a = n.before,
    b = n.after;
  return (
    <>
      <p>
        {n.application} · {n.feature} · {day(n.day, true)}
      </p>
      <p className="callout">
        {storyType(n).desc}.{" "}
        {n.name === "Cheaper model, lower quality" && a.successes && b.successes
          ? "Eval passes fell from " +
            a.eval.join("/") +
            " to " +
            b.eval.join("/") +
            ". Spend changed by " +
            new D(b.spend).div(a.spend).minus(1).times(100).toFixed(1) +
            "%, while cost per success changed by " +
            new D(b.spend)
              .times(a.successes)
              .div(a.spend)
              .div(b.successes)
              .minus(1)
              .times(100)
              .toFixed(1) +
            "%."
          : n.name.includes("Retry")
            ? "Failed calls added " +
              money(n.delta.errors, 3) +
              " on the first day. Elevated errors continued through " +
              day(n.end) +
              "."
            : n.name.includes("Price")
              ? "Applying the new rates to the prior day's non-error calls changes cost by " +
                money(n.delta.price, 3) +
                "."
              : n.name === "Feature growth"
                ? "More tasks drove spend while unit cost held steady."
                : "See the breakdown of daily costs below."}
      </p>
      <Grid heads={["Metric", day(a.day), day(b.day)]}>
        {[
          ["Spend", (r: Row) => money(r.spend, 3)],
          ["Tasks", (r: Row) => num(r.tasks)],
          ["Successful tasks", (r: Row) => num(r.successes)],
          [
            "Cost / task",
            (r: Row) =>
              r.tasks ? money(new D(r.spend).div(r.tasks), 4) : "N/A",
          ],
          ["Cost / success", (r: Row) => money(r.cost_per_success, 4)],
          ["Eval passes", (r: Row) => r.eval?.join(" / ") || "N/A"],
          ["Abstentions", (r: Row) => r.abstentions + " / " + r.tasks],
          ["Failed requests", (r: Row) => r.errors + " / " + r.requests],
          [
            "Tokens / success",
            (r: Row) =>
              r.successes ? num(Math.round(r.tokens / r.successes)) : "N/A",
          ],
          ["Price book", (r: Row) => r.versions.join(", ")],
        ].map(([name, fn]: any) => (
          <tr key={name}>
            <td>{name}</td>
            <td>{fn(a)}</td>
            <td>{fn(b)}</td>
          </tr>
        ))}
      </Grid>
      <h3>Change in daily spend</h3>
      <div className="row wrap">
        {Object.entries(n.delta).map(([k, v]) => (
          <div key={k}>
            <small>{k === "mix" ? "Mix & size" : k}</small>
            <b>{money(v, 3)}</b>
          </div>
        ))}
      </div>
      <p>
        Success means the last event for a task was successful. The comparison
        covers the first day of the change.
      </p>
      <button
        className="primary"
        onClick={() =>
          go("Event explorer", {
            start: n.day,
            end: n.end,
            application: n.application,
            feature: n.feature,
          })
        }
      >
        View events <ArrowRight size={16} />
      </button>
    </>
  );
}
export function Notes({
  notes,
  open,
}: {
  notes: Story[];
  open: (n: Story) => void;
}) {
  return (
    <section className="panel notes">
      <div className="row">
        <h2>What changed</h2>
        <span className="count">{notes.length}</span>
      </div>
      {notes.map((n, i) => {
        const { Icon, color, title } = storyType(n);
        return (
          <button className="note" key={i} onClick={() => open(n)}>
            <span className={"tile " + color}>
              <Icon size={19} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{n.application}</small>
            </span>
            <time>{day(n.day)}</time>
            <ChevronRight size={16} />
          </button>
        );
      })}
      {!notes.length && <p>No changes detected in this period.</p>}
    </section>
  );
}
export function Chart({
  rows,
  notes,
  open,
  go,
  full = false,
}: {
  rows: Daily[];
  notes: Story[];
  open: (n: Story) => void;
  go: Go;
  full?: boolean;
}) {
  const [table, setTable] = useState(false),
    [hover, setHover] = useState<number | null>(null);
  const points = series(rows),
    max = Math.max(1, ...points.map((p) => Number(p.spend))),
    step = max > 10 ? Math.ceil(max / 40) * 10 : Math.ceil(max / 4);
  const pass = points.map((p) => p.evalRate).filter((x) => x !== null);
  const low = Math.max(
    0,
    Math.floor((Math.min(1, ...pass) * 100 - 3) / 10) * 10,
  );
  const top = Math.min(
    100,
    Math.max(low + 10, Math.ceil(Math.max(...pass, 0) * 10) * 10),
  );
  const X = (i: number) =>
    points.length === 1 ? 300 : (i / (points.length - 1)) * 600;
  const Y = (p: Stats) => 200 - (Number(p.spend) / (4 * step)) * 200;
  const Q = (p: Stats) =>
    200 - (((p.evalRate || 0) * 100 - low) / (top - low)) * 200;
  const path = (y: (p: Stats) => number, k: "spend" | "evalRate") =>
    points
      .map((p, i) =>
        p[k] == null
          ? ""
          : (points[i - 1]?.[k] != null ? "L" : "M") + X(i) + "," + y(p),
      )
      .join(" ");
  const peak = points
      .filter((p) => p.spend != null)
      .sort((a, b) => Number(b.spend) - Number(a.spend))[0],
    active = hover == null ? null : points[hover];
  return (
    <section className="panel chart">
      <div className="row">
        <h2>Cost and quality</h2>
        <div className="flex">
          <button className="outline compact" onClick={() => setTable(!table)}>
            {table ? <ChartSpline size={15} /> : <Table2 size={15} />}
            {table ? "Chart" : "Table"}
          </button>
          {!full && (
            <button
              aria-label="Open trends"
              className="icon"
              onClick={() => go("Trends")}
            >
              <Expand size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="legend">
        <span>Spend (USD)</span>
        <span>Eval pass rate</span>
      </div>
      {table ? (
        <Grid
          heads={["Date", "Spend", "Eval rate", "Passes / cases", "Price book"]}
        >
          {points.map((p) => (
            <tr key={p.day}>
              <td>{day(p.day)}</td>
              <td>{money(p.spend, 4)}</td>
              <td>{pct(p.evalRate)}</td>
              <td>{p.cases ? p.passed + " / " + p.cases : "N/A"}</td>
              <td>{p.versions || "Unpriced"}</td>
            </tr>
          ))}
        </Grid>
      ) : (
        <div
          className="plot"
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(
              Math.max(
                0,
                Math.min(
                  points.length - 1,
                  Math.round(
                    ((e.clientX - r.left) / r.width) * (points.length - 1),
                  ),
                ),
              ),
            );
          }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tick" style={{ bottom: i * 25 + "%" }}>
              <span>${step * i}</span>
              <span>
                {pass.length ? low + ((top - low) * i) / 4 + "%" : ""}
              </span>
            </div>
          ))}
          <svg
            aria-hidden="true"
            viewBox="0 0 600 200"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="#5066fa" stopOpacity=".24" />
                <stop offset="1" stopColor="#5066fa" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {points.every((p) => p.spend != null) && (
              <path
                fill="url(#shade)"
                d={path(Y, "spend") + "L600,200L0,200Z"}
              />
            )}
            <path
              d={path(Y, "spend")}
              fill="none"
              stroke="#495cfa"
              strokeWidth="2.7"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
            <path
              d={path(Q, "evalRate")}
              fill="none"
              stroke="#008c80"
              strokeDasharray="6 5"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
          {points.map((p, i) => {
            const marker = notes.find((n) => n.day === p.day);
            return (
              <div
                className="point"
                key={p.day}
                style={{ left: X(i) / 6 + "%" }}
              >
                {((i % Math.ceil((points.length - 1 || 1) / 5) === 0 &&
                  i < points.length - 1 - Math.floor(points.length / 8)) ||
                  i === points.length - 1) && (
                  <span className="xt">{day(p.day)}</span>
                )}
                {(marker || i === hover || points.length === 1) && (
                  <>
                    <span className="guide" />
                    {marker ? (
                      <button
                        className={"dot " + storyType(marker).color}
                        style={{ top: Y(p) / 2 + "%" }}
                        onClick={() => open(marker)}
                        aria-label={marker.name + " " + day(p.day)}
                      />
                    ) : (
                      <span
                        className="dot blue"
                        style={{ top: Y(p) / 2 + "%" }}
                      />
                    )}
                    {p.evalRate != null && (
                      <span className="qdot" style={{ top: Q(p) / 2 + "%" }} />
                    )}
                  </>
                )}
              </div>
            );
          })}
          {active && (
            <div
              className="tip"
              style={{
                left: X(hover!) / 6 + "%",
                transform:
                  hover! >= points.length / 2
                    ? "translateX(-105%)"
                    : "translateX(5%)",
              }}
            >
              <b>{day(active.day, true)}</b>
              <br />
              {money(active.spend)} · {active.versions}
              <br />
              Eval {pct(active.evalRate)} ({active.passed}/{active.cases})
            </div>
          )}
        </div>
      )}
      <div className="takeaway">
        <Activity size={16} />
        {peak
          ? "Spend peaked at " +
            money(peak.spend) +
            " on " +
            day(peak.day) +
            ". " +
            (peak.cases
              ? "Evals passed " +
                num(peak.passed) +
                " of " +
                num(peak.cases) +
                " cases that day."
              : "No evals that day.")
          : "No priced usage."}
      </div>
    </section>
  );
}
export function Metrics({
  s,
  prior,
  f,
  go,
  notes,
}: {
  s: Stats;
  prior: Stats | null;
  f: Filter;
  go: Go;
  notes: Story[];
}) {
  const [detail, setDetail] = useState(-1);
  const cards: [string, string, string, any, any, string][] = [
    [
      "Cost per success",
      money(s.unit, 4),
      s.unit
        ? money(s.spend) + " / " + num(s.successes) + " successes"
        : s.unpriced
          ? "Unpriced events excluded"
          : s.unknown
            ? "Missing task IDs"
            : "No successful tasks",
      s.unit,
      prior?.unit,
      "All priced usage, including retries and abstentions, divided by successful tasks.",
    ],
    [
      "Total spend",
      money(s.spend),
      num(s.requests) + " requests",
      s.spend,
      prior?.spend,
      "Input, cached input and output costs, rounded once per event to six decimal places.",
    ],
    [
      "Total tasks",
      num(s.tasks),
      num(s.successes) + " successful",
      s.tasks,
      prior?.tasks,
      "Distinct task IDs within each UTC day, application, feature, provider and model. Retries count once.",
    ],
    [
      "Success rate",
      pct(s.rate),
      s.unknown
        ? "Missing task IDs"
        : num(s.successes) + " / " + num(s.tasks) + " tasks",
      s.rate,
      prior?.rate,
      "The last event for each task must report success. Abstentions and terminal errors stay in the denominator.",
    ],
  ];
  const base = offset(
    f.start,
    -Math.round((Date.parse(f.end) - Date.parse(f.start)) / 86400000) - 1,
  );
  return (
    <div className="cards">
      {cards.map(([name, value, sub, a, b, explain], i) => {
        const change =
          a != null && b != null && Number(b) !== 0
            ? new D(a).minus(b).div(b).times(100)
            : null;
        const up = change?.gt(0);
        return (
          <button
            className={"panel metric m" + i}
            key={name}
            onClick={() => setDetail(i)}
          >
            {i === 0 && (
              <svg
                aria-hidden="true"
                className="waves"
                viewBox="0 0 300 145"
                preserveAspectRatio="none"
              >
                {Array.from({ length: 22 }, (_, j) => (
                  <path
                    key={j}
                    d={
                      "M80 " +
                      (180 - j * 1.8) +
                      " C210 " +
                      (92 - j * 3) +
                      " 224 " +
                      (210 - j * 5) +
                      " 320 " +
                      (50 - j * 2.6)
                    }
                    fill="none"
                    stroke="#fff"
                    strokeOpacity=".25"
                    strokeWidth=".8"
                  />
                ))}
              </svg>
            )}
            <span>
              {name} <CircleHelp size={14} />
            </span>
            <strong>{value}</strong>
            <span>
              {change && (
                <em className={up === i < 2 ? "bad" : "good"}>
                  {up ? <ArrowUpRight /> : <ArrowDownRight />}
                  {change.abs().toFixed(1)}%
                </em>
              )}
              <small>{sub}</small>
            </span>
          </button>
        );
      })}
      {detail >= 0 && (
        <Modal title={cards[detail][0]} close={() => setDetail(-1)}>
          <p>{cards[detail][5]}</p>
          <h3>
            {cards[detail][1]} · {period(f)}
          </h3>
          <p>
            {cards[detail][2]} · {s.versions} · USD
          </p>
          <p>
            {prior
              ? "Previous period (" +
                day(base) +
                " – " +
                day(offset(f.start, -1)) +
                ") measured " +
                [
                  money(prior.unit, 4),
                  money(prior.spend),
                  num(prior.tasks),
                  pct(prior.rate),
                ][detail] +
                "."
              : "No complete prior window is available."}
          </p>
          {notes.length > 0 && (
            <p>
              Largest detected daily spend change in this window came from{" "}
              {notes
                .slice()
                .sort(
                  (a, b) =>
                    Math.abs(+b.delta.change) - Math.abs(+a.delta.change),
                )[0]
                .name.toLowerCase()}
              . See What changed for the calculation.
            </p>
          )}
          <button className="primary" onClick={() => go("Event explorer", f)}>
            Inspect events <ArrowRight size={16} />
          </button>
        </Modal>
      )}
    </div>
  );
}
export function Breakdown({
  rows,
  go,
  f,
  mini = false,
}: {
  rows: Daily[];
  go: Go;
  f: Filter;
  mini?: boolean;
}) {
  const [by, setBy] = useState<Dim>("application"),
    [sort, setSort] = useState<"spend" | "tasks" | "unit" | "tokens" | "rate">(
      "spend",
    );
  const all = totals(rows);
  const groups = uniq(rows.map((r) => r[by]))
    .map((name) => ({ name, ...totals(rows.filter((r) => r[by] === name)) }))
    .sort((a, b) => Number(b[sort]) - Number(a[sort]));
  return (
    <section className="panel breakdown">
      <div className="row">
        <h2>{mini ? "Spend by application" : "Usage breakdown"}</h2>
        {mini ? (
          <button className="link" onClick={() => go("Breakdowns")}>
            View all <ArrowRight size={15} />
          </button>
        ) : (
          <div className="flex wrap">
            <select
              aria-label="Group by"
              value={by}
              onChange={(e) => setBy(e.target.value as Dim)}
            >
              {dims.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
            >
              {["spend", "tasks", "unit", "tokens", "rate"].map((d) => (
                <option key={d} value={d}>
                  Sort by {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <Grid
        heads={[
          by,
          "Spend",
          "Share",
          ...(mini ? [] : ["Tokens"]),
          "Tasks",
          "Success rate",
          "Cost / success",
          ...(mini ? [] : ["Price book", "Unpriced"]),
        ]}
      >
        {groups.map((g, i) => {
          const share =
            all.spend?.gt(0) && g.spend
              ? g.spend.div(all.spend).toNumber()
              : null;
          return (
            <tr key={g.name}>
              <td>
                <button
                  className="name"
                  onClick={() => go("Event explorer", { ...f, [by]: g.name })}
                >
                  <Badge name={g.name} />
                  {g.name}
                </button>
              </td>
              <td>{money(g.spend)}</td>
              <td>
                <div className="flex">
                  <span className="bar">
                    <i
                      style={{
                        width: pct(share),
                        background: ["#5262fb", "#9872ec", "#1ca893"][i % 3],
                      }}
                    />
                  </span>
                  {pct(share)}
                </div>
              </td>
              {!mini && <td>{num(g.tokens)}</td>}
              <td>{num(g.tasks)}</td>
              <td>
                {pct(g.rate)}
                <small>
                  {num(g.successes)} / {num(g.tasks)}
                </small>
              </td>
              <td>
                {money(g.unit, 4)}
                <small>
                  {money(g.spend)} / {num(g.successes)}
                </small>
              </td>
              {!mini && (
                <>
                  <td>{g.versions}</td>
                  <td>{g.unpriced}</td>
                </>
              )}
            </tr>
          );
        })}
      </Grid>
    </section>
  );
}
export function Quality({ s }: { s: Stats }) {
  const rating = s.q("human_rating");
  return (
    <section className="panel pad">
      <h2>Quality signals</h2>
      <div className="stats">
        {[
          ["Eval passes", s.q("eval_pass_rate")],
          ["Citation coverage", s.q("citation_coverage")],
          ["Abstentions", [s.abstentions, s.unknown ? 0 : s.tasks]],
          ["Request errors", [s.errors, s.requests]],
        ].map(([name, [n, d]]: any) => (
          <div key={name}>
            {name}
            <b>{pct(n, d)}</b>
            <small>
              {num(n)} / {num(d)}
            </small>
          </div>
        ))}
        <div>
          Human rating
          <b>
            {rating[1] ? (rating[0] / rating[1]).toFixed(2) + " / 5" : "N/A"}
          </b>
          <small>{rating[1]} ratings</small>
        </div>
        <div>
          Latency p50 / p95<b>{s.n ? s.p50 + " / " + s.p95 + " ms" : "N/A"}</b>
          <small>{num(s.n)} samples</small>
        </div>
      </div>
    </section>
  );
}
