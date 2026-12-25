import ast
import json
from datetime import date
from decimal import Decimal as D
from pathlib import Path

import pytest

from app import engine
from app.schemas import Quality

cases = json.loads(
    Path(__file__).with_name("golden").joinpath("cases.json").read_text()
)


@pytest.mark.parametrize("case", cases, ids=[c["label"] for c in cases])
def test_reference(case):
    result = [engine.price(e, case["row"])[-1] for e in case["events"]]
    assert result == list(map(D, case["expected"])), case["reason"]
    assert sum(result) == D(case["total"])


def test_no_binary_money():
    nodes = list(ast.walk(ast.parse(Path(engine.__file__).read_text())))
    assert not any(
        isinstance(n, ast.Constant)
        and isinstance(n.value, float)
        or isinstance(n, ast.Name)
        and n.id == "float"
        for n in nodes
    )


def test_missing():
    assert engine.price({}, None) is None


def test_bad_cache():
    with pytest.raises(ValueError):
        engine.price({"input_tokens": 1, "cached_input_tokens": 2}, {"unit": 1000})


@pytest.mark.parametrize(
    "day,version",
    [
        ("2025-12-31", None),
        ("2026-01-01", "v1"),
        ("2026-11-29", "v1"),
        ("2026-11-30", "v2"),
        ("2026-12-31", "v2"),
        ("2027-01-01", None),
    ],
)
def test_edges(day, version):
    rows = [
        dict(
            provider="A",
            model="M",
            version="v1",
            effective_from="2026-01-01",
            effective_to="2026-11-30",
        ),
        dict(
            provider="A",
            model="M",
            version="v2",
            effective_from="2026-11-30",
            effective_to="2027-01-01",
        ),
    ]
    assert (engine.select(rows, day, "A", "M") or {}).get("version") == version


@pytest.mark.parametrize(
    "day,expected",
    [
        (date(2024, 2, 10), "29"),
        (date(2026, 2, 10), "28"),
        (date(2026, 1, 10), "31"),
        (date(2026, 9, 10), "30"),
    ],
)
def test_burn(day, expected):
    result = engine.burn(D("10"), D("20"), day)
    assert result["burn"] == 50 and result["projected"] == D(expected)


def test_zero_invoice():
    assert engine.reconcile(D(0), D(10), 1)["percent"] is None


@pytest.mark.parametrize(
    "success,unknown,unpriced,expected",
    [(0, 0, 0, None), (2, 1, 0, None), (2, 0, 1, None), (2, 0, 0, D("0.5"))],
)
def test_unit(success, unknown, unpriced, expected):
    s = engine.summary(
        [
            dict(
                version="v1",
                events=3,
                spend=D("1"),
                tasks=3,
                successes=success,
                abstentions=1,
                latencies=[],
                quality=None,
                unpriced=unpriced,
                unknown=unknown,
            )
        ]
    )
    assert s["cost_per_success"] == expected and not s["quality"]
    if not unknown:
        assert s["abstention_rate"] == D(".333333")


@pytest.mark.parametrize("n,d", [(0, 0), (-1, 1), (3, 2), (1, None)])
def test_quality(n, d):
    with pytest.raises(ValueError):
        Quality(
            id="q",
            application="A",
            feature="F",
            model="M",
            provider="P",
            day="2026-01-01",
            metric="eval_pass_rate",
            numerator=n,
            denominator=d,
            source="T",
        )
