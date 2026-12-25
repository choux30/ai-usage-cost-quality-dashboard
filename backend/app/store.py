import hashlib
import json
import os
from datetime import UTC
from decimal import Decimal as D
from pathlib import Path

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import ValidationError

from .engine import burn, decompose, price, reconcile, select, summary
from .schemas import Import, Quality, Usage

ROOT = Path(__file__).resolve().parents[1]


def connect():
    return psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row, options="-c timezone=UTC"
    )


def migrate(db):
    db.execute("select pg_advisory_xact_lock(718822)")
    db.execute("create table if not exists migrations(name text primary key)")
    for file in sorted((ROOT / "migrations").glob("*.sql")):
        if not db.execute(
            "select 1 from migrations where name=%s", (file.name,)
        ).fetchone():
            db.execute(file.read_text())
            db.execute("insert into migrations values(%s)", (file.name,))


def lock(db):
    db.execute("select pg_advisory_xact_lock(718822)")


def audit(db, kind, data, actor="writer"):
    prev = db.execute(
        "select entry_hash from audit_log order by id desc limit 1"
    ).fetchone()
    prev = prev["entry_hash"] if prev else ""
    digest = hashlib.sha256(
        json.dumps([prev, actor, kind, data], sort_keys=True, default=str).encode()
    ).hexdigest()
    db.execute(
        "insert into audit_log(actor,kind,payload,previous_hash,entry_hash) values(%s,%s,%s,%s,%s)",
        (actor, kind, Jsonb(data), prev, digest),
    )


def book(db):
    return db.execute(
        "select * from price_rows join price_book_versions using(version) order by effective_from,id"
    ).fetchall()


def add_book(db, b):
    lock(db)
    conflict = db.execute(
        """select version from price_book_versions where version=%s or
    daterange(effective_from,effective_to,'[)') && daterange(%s,%s,'[)')""",
        (b.version, b.effective_from, b.effective_to),
    ).fetchone()
    if conflict:
        raise HTTPException(409, "Conflicts with " + conflict["version"])
    db.execute(
        "insert into price_book_versions values(%s,%s,%s,%s)",
        (b.version, b.currency, b.effective_from, b.effective_to),
    )
    for r in b.rows:
        db.execute(
            "insert into price_rows(version,provider,model,input_rate,output_rate,cached_rate,unit,title,url,accessed,review_by) values("
            + ",".join(["%s"] * 11)
            + ")",
            (b.version, *r.model_dump().values()),
        )
    audit(db, "book", b.model_dump(mode="json"))


def insert_events(db, records, source, batch=None):
    prices = book(db)
    with db.cursor().copy(
        "copy usage_events(id,occurred_at,application,feature,provider,model,input_tokens,output_tokens,cached_input_tokens,request_count,latency_ms,status,task_id,supersedes,source,import_batch_id) from stdin"
    ) as cp:
        for e in records:
            cp.write_row((*e.values(), source, batch))
    with db.cursor().copy(
        "copy priced_events(event_id,version,price_row_id,input_cost,output_cost,cached_cost,cost) from stdin"
    ) as cp:
        for e in records:
            day = e["occurred_at"].astimezone(UTC).date()
            r = select(prices, day, e["provider"], e["model"])
            if r:
                cp.write_row((e["id"], r["version"], r["id"], *price(e, r)))


def insert_quality(db, records):
    with db.cursor().copy(
        "copy quality_records(id,application,feature,provider,model,day,metric,numerator,denominator,source) from stdin"
    ) as cp:
        for r in records:
            cp.write_row(tuple(r.values()))


def ingest(db, b):
    lock(db)
    mapped = isinstance(b, Import)
    commit = not mapped or b.commit
    quality = b.kind == "quality"
    schema = Quality if quality else Usage
    fields = schema.model_fields
    mapping = b.mapping if mapped else {k: k for k in fields}
    missing = [k for k, v in fields.items() if v.is_required() and not mapping.get(k)]
    if missing:
        raise HTTPException(422, "Unmapped required fields: " + ", ".join(missing))
    if set(mapping) - set(fields):
        raise HTTPException(422, "Unsupported target field")
    exists = db.execute(
        "select report from import_batches where id=%s", (b.key,)
    ).fetchone()
    report = dict(
        received=len(b.rows),
        accepted=0,
        duplicates=0,
        rejected=0,
        issues=[],
        committed=commit,
    )
    if exists:
        report["duplicates"] = (
            exists["report"]["accepted"] + exists["report"]["duplicates"]
        )
        report["rejected"] = exists["report"]["rejected"]
        report["issues"] = exists["report"]["issues"]
        report["received"] = exists["report"]["received"]
        return report
    seen = set()
    targets = set()
    accepted = []
    table = "quality_records" if quality else "usage_events"
    for i, raw in enumerate(b.rows, 1):
        try:
            row = (
                {
                    k: raw[v]
                    for k, v in mapping.items()
                    if v in raw and raw[v] not in ("", None)
                }
                if mapped
                else raw
            )
            e = schema.model_validate(row).model_dump()
            if (
                e["id"] in seen
                or db.execute(
                    f"select 1 from {table} where id=%s", (e["id"],)
                ).fetchone()
            ):
                report["duplicates"] += 1
                continue
            target = e.get("supersedes")
            if target:
                if (
                    target in targets
                    or not db.execute(
                        "select 1 from current_events where id=%s", (target,)
                    ).fetchone()
                ):
                    raise ValueError("Correction needs an existing active event")
                targets.add(target)
            accepted.append(e)
            seen.add(e["id"])
        except (ValidationError, ValueError) as exc:
            msg = (
                "; ".join(
                    (
                        str(err["loc"][0])
                        if err["loc"] and err["loc"][0] in fields
                        else "Row"
                    )
                    + " "
                    + err["msg"]
                    for err in exc.errors()
                )
                if isinstance(exc, ValidationError)
                else str(exc)
            )
            report["issues"].append(dict(row=i, reason=msg))
    report.update(accepted=len(accepted), rejected=len(report["issues"]))
    if commit:
        db.execute(
            "insert into import_batches values(%s,%s,%s,%s)",
            (b.key, b.kind, Jsonb(mapping), Jsonb(report)),
        )
        if quality:
            insert_quality(db, accepted)
        else:
            insert_events(db, accepted, "import" if mapped else "api", b.key)
            refresh(db)
        audit(db, "batch", dict(key=b.key, **report))
    return report


def daily(db):
    return db.execute("""with sums as (select day,application,feature,provider,model,metric,
    json_build_array(sum(numerator),sum(denominator)) pair from quality_records group by 1,2,3,4,5,6),
    q as (select day,application,feature,provider,model,json_object_agg(metric,pair) quality
    from sums group by 1,2,3,4,5)
    select * from daily left join q using(day,application,feature,provider,model)
    order by day,application,feature""").fetchall()


def budgets(db):
    rows = db.execute("""with latest as (select distinct on(application,month) * from budgets order by application,month,version desc),
    bounds as (select max(day) as last from daily)
    select b.*,least(last,(month+interval '1 month -1 day')::date) as asof,
    coalesce(sum(spend),0) spent,coalesce(sum(unpriced),0) unpriced,
    array_remove(array_agg(distinct d.version),null) versions from latest b cross join bounds
    left join daily d on b.application=d.application and d.day>=month and d.day<month+interval '1 month'
    group by b.id,b.application,b.month,b.amount,b.thresholds,b.currency,b.version,b.created_at,last
    order by month desc,b.application""").fetchall()
    for r in rows:
        if r["asof"] >= r["month"]:
            r.update(burn(r["spent"], r["amount"], r["asof"]))
        else:
            r.update(burn=D(0), projected=None)
    return rows


def check_alerts(db):
    for b in budgets(db):
        for threshold in b["thresholds"]:
            if b["burn"] >= threshold:
                db.execute(
                    "insert into alerts(budget_id,threshold,burn,projected,method) values(%s,%s,%s,%s,%s) on conflict do nothing",
                    (b["id"], threshold, b["burn"], b["projected"], b["method"]),
                )


def refresh(db):
    db.execute("refresh materialized view daily")
    check_alerts(db)


def set_budget(db, b):
    lock(db)
    if b.month.day != 1:
        raise HTTPException(422, "Use the first day of the month")
    db.execute(
        """insert into budgets(application,month,amount,thresholds,version)
    select %s,%s,%s,%s,coalesce(max(version),0)+1 from budgets where application=%s and month=%s""",
        (b.application, b.month, b.amount, Jsonb(b.thresholds), b.application, b.month),
    )
    audit(db, "budget", b.model_dump(mode="json"))
    check_alerts(db)


def window(rows, start, end, **dims):
    return [
        r
        for r in rows
        if start <= r["day"] <= end and all(not v or r[k] == v for k, v in dims.items())
    ]


def invoice(db, start, end, provider, invoice, save=False):
    if save:
        lock(db)
    t = summary(window(daily(db), start, end, provider=provider))
    if t["spend"] is None:
        raise HTTPException(422, "No priced events in this period")
    result = dict(
        provider=provider,
        start=start,
        end=end,
        versions=t["versions"],
        **reconcile(invoice, t["spend"], t["unpriced"]),
    )
    if save:
        db.execute(
            "insert into reconciliations(provider,period_start,period_end,invoice,estimate,gap,percent,reasons,versions) values(%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (
                provider,
                start,
                end,
                invoice,
                t["spend"],
                result["gap"],
                result["percent"],
                Jsonb(result["reasons"]),
                Jsonb(t["versions"]),
            ),
        )
        audit(
            db,
            "reconciliation",
            dict(
                provider=provider, invoice=str(invoice), start=str(start), end=str(end)
            ),
        )
    return result


def anomalies(db, rows):
    from datetime import timedelta

    notes = []
    last = {}
    prices = book(db)
    # A daily switch is attributable only where both days have one serving route.
    from collections import Counter

    counts = Counter((r["day"], r["application"], r["feature"]) for r in rows)
    for r in rows:
        key = (r["application"], r["feature"])
        if counts[(r["day"], *key)] != 1:
            last.pop(key, None)
            continue
        prior = last.get(key)
        last[key] = r
        if (
            not r["spend"]
            or not prior
            or not prior["spend"]
            or r["day"] - prior["day"] != timedelta(days=1)
        ):
            continue
        if r["unpriced"] or prior["unpriced"]:
            continue
        old = prior["spend"] - (prior["error_spend"] or 0)
        if prior["version"] != r["version"]:
            rate = select(prices, r["day"], prior["provider"], prior["model"])
            if not rate:
                continue
            raw = db.execute(
                """select * from current_events where day=%s and application=%s and feature=%s and provider=%s and model=%s and status!='error'""",
                (
                    *[
                        prior[k]
                        for k in ("day", "application", "feature", "provider", "model")
                    ],
                ),
            ).fetchall()
            old = sum((price(e, rate)[-1] for e in raw), D(0))
        delta = decompose(prior, r, old)

        def facts(x):
            return {k: v for k, v in summary([x]).items() if k != "quality"} | dict(
                day=x["day"],
                model=x["model"],
                eval=(x["quality"] or {}).get("eval_pass_rate"),
            )

        a, b = facts(prior), facts(r)
        if delta["errors"] > prior["spend"] / 2 and b["error_rate"] > a["error_rate"]:
            name = "Retry surge"
        elif a["model"] != b["model"]:
            drop = (
                a["eval"]
                and b["eval"]
                and b["eval"][0] * a["eval"][1] < a["eval"][0] * b["eval"][1]
            )
            name = (
                "Model switch"
                if not drop or delta["change"] >= 0
                else "Cheaper model, lower quality"
            )
        elif delta["price"] and abs(delta["price"]) >= prior["spend"] / 20:
            name = "Price change"
        elif (
            a["tasks"] > 0
            and a["cost_per_success"] is not None
            and a["eval"]
            and b["tasks"] >= a["tasks"] * 2
            and a["cost_per_success"] == b["cost_per_success"]
            and a["eval"] == b["eval"]
        ):
            name = "Feature growth"
        elif delta["volume"] > prior["spend"]:
            name = "Volume increase"
        else:
            continue
        end = r["day"]
        if name == "Retry surge":
            for nxt in rows:
                if (
                    (nxt["application"], nxt["feature"]) == key
                    and nxt["day"] == end + timedelta(days=1)
                    and (nxt["errors"] or 0) > 0
                ):
                    end = nxt["day"]
        notes.append(
            dict(
                name=name,
                day=r["day"],
                end=end,
                application=key[0],
                feature=key[1],
                before=a,
                after=b,
                delta=delta,
            )
        )
    return notes[::-1]


def snapshot(db, offline=False):
    rows = daily(db)
    data = dict(
        daily=rows,
        notes=anomalies(db, rows),
        book=book(db),
        budgets=budgets(db),
        engine="1.0",
        seed="90d.1" if os.getenv("DEMO_SEED", "1") == "1" else "off",
        alerts=db.execute("select * from alerts order by id desc").fetchall(),
        invoices=db.execute(
            "select * from reconciliations order by id desc"
        ).fetchall(),
        imports=db.execute(
            "select * from import_batches order by created_at desc limit 50"
        ).fetchall(),
    )
    if offline:
        keys = [
            "id",
            "occurred_at",
            "application",
            "feature",
            "provider",
            "model",
            "input_tokens",
            "output_tokens",
            "cached_input_tokens",
            "request_count",
            "latency_ms",
            "status",
            "task_id",
            "version",
            "cost",
            "input_cost",
            "output_cost",
            "cached_cost",
            "price_row_id",
            "source",
        ]
        data["keys"] = keys
        data["events"] = [
            list(e.values())
            for e in db.execute(
                "select "
                + ",".join(keys)
                + " from current_events order by occurred_at desc,id desc"
            )
        ]
    return data
