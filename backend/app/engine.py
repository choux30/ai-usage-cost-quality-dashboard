"""All accounting happens in USD. Event costs are rounded once, after summing legs."""

from calendar import monthrange
from datetime import date
from decimal import ROUND_HALF_UP, getcontext
from decimal import Decimal as D

getcontext().prec = 48
MICRO = D("0.000001")


def price(event, row):
    if not row:
        return None
    cached = event.get("cached_input_tokens") or 0
    if not 0 <= cached <= event["input_tokens"]:
        raise ValueError("Cached tokens must be a subset of input")
    unit = D(row["unit"])
    cache_rate = row.get("cached_rate")
    if cache_rate is None:
        cache_rate = row["input_rate"]
    legs = [
        (event["input_tokens"] - cached) * D(row["input_rate"]) / unit,
        event["output_tokens"] * D(row["output_rate"]) / unit,
        cached * D(cache_rate) / unit,
    ]
    return (*legs, sum(legs, D(0)).quantize(MICRO, rounding=ROUND_HALF_UP))


def select(rows, day, provider, model, version=None):
    for r in rows:
        if (provider, model) != (r["provider"], r["model"]):
            continue
        if version is not None:
            if r["version"] == version:
                return r
        elif r["effective_from"] <= day and (
            not r["effective_to"] or day < r["effective_to"]
        ):
            return r
    return None


def ratio(a, b):
    return (
        (D(a) / b).quantize(MICRO, rounding=ROUND_HALF_UP)
        if b and a is not None
        else None
    )


def summary(rows):
    out = {
        k: sum(int(r.get(k) or 0) for r in rows)
        for k in (
            "events",
            "requests",
            "errors",
            "tasks",
            "unknown",
            "successes",
            "abstentions",
            "tokens",
            "unpriced",
        )
    }
    out["versions"] = sorted({r["version"] for r in rows if r["version"]})
    out["spend"] = (
        sum((r["spend"] or D(0) for r in rows), D(0))
        if out["events"] > out["unpriced"]
        else None
    )
    out["success_rate"] = (
        ratio(out["successes"], out["tasks"]) if not out["unknown"] else None
    )
    out["cost_per_success"] = (
        ratio(out["spend"], out["successes"])
        if not out["unpriced"] and not out["unknown"]
        else None
    )
    out["error_rate"] = ratio(out["errors"], out["requests"])
    out["abstention_rate"] = (
        ratio(out["abstentions"], out["tasks"]) if not out["unknown"] else None
    )
    times = sorted(t for r in rows for t in r["latencies"] or [])
    for p in (50, 95):
        out[f"p{p}"] = times[(len(times) * p + 99) // 100 - 1] if times else None
    out["quality"] = {}
    for r in rows:
        for k, (n, d) in (r["quality"] or {}).items():
            q = out["quality"].setdefault(k, dict(numerator=0, denominator=0))
            q["numerator"] += n
            q["denominator"] += d
            q["value"] = ratio(q["numerator"], q["denominator"])
    return out


def burn(spend, amount, day: date):
    days = monthrange(day.year, day.month)[1]
    return dict(
        spend=spend,
        burn=ratio(spend * 100, amount),
        projected=ratio(spend * days, day.day),
        method="Month-to-date daily average × calendar days",
    )


def reconcile(invoice, estimate, unpriced):
    gap = invoice - estimate
    return dict(
        invoice=invoice,
        estimate=estimate,
        gap=gap,
        percent=ratio(gap * 100, invoice),
        unpriced=unpriced,
        reasons=(["Unpriced models"] if unpriced else [])
        + ["Credits", "Taxes", "Missing imports", "Rounding"],
    )


def decompose(before, after, old_usage_at_new_rates):
    """Reprice non-errors first, scale by non-error calls, then isolate mix and errors."""
    old, new = before["spend"], after["spend"]
    a, b = before["error_spend"] or D(0), after["error_spend"] or D(0)
    calls = before["requests"] - (before["errors"] or 0)
    current = after["requests"] - (after["errors"] or 0)
    volume = ratio(old_usage_at_new_rates * (current - calls), calls) if calls else D(0)
    price_change = old_usage_at_new_rates - (old - a)
    return dict(
        volume=volume,
        price=price_change,
        errors=b - a,
        mix=new - b - old_usage_at_new_rates - volume,
        change=new - old,
    )
