import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal as D
from random import Random

from app import store
from app.schemas import Book, Budget


def seed(db):
    store.lock(db)
    if db.execute("select 1 from price_book_versions").fetchone():
        return
    for b in json.loads((store.ROOT / "seeds/prices.json").read_text()):
        for r in b["rows"]:
            r.update(
                title="Illustrative rates",
                url="seed://illustrative",
                accessed="2026-09-20",
                review_by="2027-01-01",
            )
        store.add_book(db, Book(**b))
    rng = Random(909)
    events = []
    quality = []
    for i in range(90):
        day = date(2026, 9, 27) + timedelta(days=i)
        small = day >= date(2026, 12, 5)
        retry = date(2026, 12, 12) <= day <= date(2026, 12, 14)
        steady = date(2026, 12, 11) <= day <= date(2026, 12, 15)
        notice = 120 if steady else rng.randrange(83, 151)
        slices = [
            (
                "Notice Explainer",
                "Explanations",
                "Northstar",
                "Atlas Large",
                notice,
                92,
                94 if steady else rng.randrange(88, 99),
                10500,
                2400,
            ),
            (
                "Benefits Navigator",
                "Eligibility",
                "Northstar",
                "Atlas Small" if small else "Atlas Large",
                100,
                56 if small else 90,
                82 if small else 93,
                8500,
                2100,
            ),
            (
                "Support Copilot",
                "Answers",
                "Meridian",
                "Nova Pro",
                80,
                95,
                92,
                8000,
                3000,
            ),
        ]
        if i >= 82:
            slices.append(
                (
                    "Support Copilot",
                    "Summaries",
                    "Meridian",
                    "Nova Lite",
                    20 * (i - 81),
                    95,
                    96,
                    8500,
                    2000,
                )
            )
        if i == 4:
            slices.append(
                (
                    "Notice Explainer",
                    "Legacy",
                    "Northstar",
                    "Retired",
                    1,
                    100,
                    90,
                    500,
                    100,
                )
            )
        for app, feature, provider, model, count, rate, passes, tin, tout in slices:
            dims = dict(
                application=app, feature=feature, provider=provider, model=model
            )
            for k, n, d in [
                ("eval_pass_rate", passes, 100),
                ("human_rating", 84 if rate >= 90 else 70, 20),
                ("citation_coverage", passes + 1, 100),
            ]:
                quality.append(
                    dict(
                        id=f"q{len(quality)}",
                        **dims,
                        day=day,
                        metric=k,
                        numerator=n,
                        denominator=d,
                        source="Synthetic benchmark",
                    )
                )
            for t in range(count):
                task = f"T{len(events) + 10000}"
                moment = datetime.combine(
                    day, datetime.min.time(), tzinfo=UTC
                ) + timedelta(seconds=t * 450 + 3600)
                for failed in (
                    [True, False] if retry and feature == "Explanations" else [False]
                ):
                    calls = 2 if failed else 1
                    status = (
                        "error"
                        if failed
                        else "success"
                        if t < count * rate // 100
                        else "abstained"
                    )
                    events.append(
                        dict(
                            id=f"E{len(events) + 10000}",
                            occurred_at=moment - timedelta(seconds=int(failed)),
                            **dims,
                            input_tokens=tin * calls,
                            output_tokens=tout * calls,
                            cached_input_tokens=(
                                750
                                if i == 5 and feature == "Explanations" and t == 0
                                else 1000 * calls
                            )
                            if tin >= 1000
                            else None,
                            request_count=calls,
                            latency_ms=rng.randrange(350, 2100),
                            status=status,
                            task_id=task,
                            supersedes=None,
                        )
                    )
    store.insert_events(db, events, "seed")
    store.insert_quality(db, quality)
    store.refresh(db)
    for month in (10, 11, 12):
        for app, amount in zip(
            ["Notice Explainer", "Benefits Navigator", "Support Copilot"],
            [780, 450, 580],
        ):
            store.set_budget(
                db,
                Budget(application=app, month=date(2026, month, 1), amount=D(amount)),
            )
    a, b = date(2026, 10, 1), date(2026, 10, 31)
    spend = store.summary(store.window(store.daily(db), a, b, provider="Northstar"))[
        "spend"
    ]
    store.invoice(db, a, b, "Northstar", spend - D(7), True)
    store.audit(db, "seed", dict(events=len(events), quality=len(quality)), "seed")
