import os
from decimal import Decimal as D

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import store
from app.main import app, db_session

W = {"X-API-Key": os.environ["WRITER_KEY"]}
R = {"X-API-Key": os.environ["READER_KEY"]}
Q = "?start=2026-11-28&end=2026-12-25"
E = dict(
    id="XX",
    occurred_at="2026-12-04T10:00:00Z",
    application="Test",
    feature="Case",
    provider="Northstar",
    model="Atlas Large",
    input_tokens=1000000,
    output_tokens=0,
    status="success",
    task_id="T",
)
B = dict(key="test", rows=[E])
M = {k: k for k in E}
IMPORT = dict(**B, mapping=M)


@pytest.fixture(scope="session", autouse=True)
def initialized():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    with store.connect() as db:
        with db.transaction(force_rollback=True):
            app.dependency_overrides[db_session] = lambda: db
            try:
                yield db
            finally:
                app.dependency_overrides.clear()


@pytest.fixture
def c(initialized, db):
    return initialized


def test_snapshot(c):
    r = c.get("/snapshot", headers=R).json()
    assert len({d["day"] for d in r["daily"]}) == 90
    assert sum(d["events"] for d in r["daily"]) == 27651
    assert len(r["notes"]) == 4


def test_overview(c):
    s = c.get("/overview" + Q, headers=R).json()
    assert (
        D(s["spend"]) == D("1688.7032")
        and s["successes"] == 7752
        and s["tasks"] == 9178
    )
    assert D(s["cost_per_success"]) == D(".217841")
    assert s["versions"] == ["v1", "v2"]
    assert s["quality"]["eval_pass_rate"]["denominator"] == 9200
    assert s["abstentions"] == 1426


@pytest.mark.parametrize(
    "path",
    [
        "/overview",
        "/events",
        "/breakdowns",
        "/timeseries",
        "/price-book",
        "/anomalies",
        "/budgets",
        "/imports",
        "/snapshot",
    ],
)
def test_auth(c, path):
    assert c.get(path + Q).status_code == 401
    assert c.get(path + Q, headers=R).status_code == 200


@pytest.mark.parametrize(
    "path,payload",
    [
        ("/events/batches", B),
        ("/imports", IMPORT),
        ("/budgets", {}),
        ("/alerts/1/acknowledge", {}),
        ("/price-book", {}),
        (
            "/reconciliations",
            dict(
                start="2026-10-01",
                end="2026-10-31",
                invoice="30",
                provider="Northstar",
                save=True,
            ),
        ),
    ],
)
def test_reader(c, path, payload):
    assert c.post(path, headers=R, json=payload).status_code == 403


def test_replay(c):
    for key, expected in [("one", 1), ("one", 0), ("two", 0)]:
        report = c.post("/events/batches", headers=W, json={**B, "key": key}).json()
        assert report["accepted"] == expected and report["duplicates"] == 1 - expected
    assert c.get("/events" + Q + "&application=Test", headers=R).json()["total"] == 1


def test_mapping(c):
    batch = {
        **IMPORT,
        "rows": [{**E, "vendor": "Meridian", "model": "Nova Pro", "extra": "ignored"}],
        "mapping": {**M, "provider": "vendor"},
    }
    for commit in [False, True]:
        result = c.post("/imports", headers=W, json=dict(**batch, commit=commit)).json()
        assert result["accepted"] == 1
        s = c.get("/overview" + Q + "&application=Test", headers=R).json()
        assert s["events"] == int(commit)
        if commit:
            assert D(s["spend"]) == 10
    assert (
        c.post("/imports", headers=W, json=dict(**batch, commit=True)).json()[
            "duplicates"
        ]
        == 1
    )


def test_missing_mapping(c):
    r = c.post("/imports", headers=W, json={**IMPORT, "mapping": {}})
    assert r.status_code == 422 and "model" in r.text


@pytest.mark.parametrize(
    "change",
    [
        dict(prompt="secret"),
        dict(user_id=10),
        dict(response="abc"),
        dict(input_tokens=-1),
        dict(cached_input_tokens=1000001),
        dict(status="ok"),
        dict(supersedes="missing"),
        dict(request_count=0),
        dict(occurred_at="2020-01-01"),
    ],
)
def test_validation(c, change):
    r = c.post(
        "/events/batches", headers=W, json=dict(key="check", rows=[{**E, **change}, E])
    ).json()
    assert r["rejected"] == 1 and r["accepted"] == 1 and r["issues"][0]["row"] == 1
    assert "secret" not in str(r)


def test_corrections(c):
    for i in range(3):
        row = {
            **E,
            "id": f"entry{i}",
            "input_tokens": i * 1000000,
            "supersedes": f"entry{i - 1}" if i else None,
        }
        assert (
            c.post(
                "/events/batches", headers=W, json=dict(key=f"b{i}", rows=[row])
            ).json()["accepted"]
            == 1
        )
    s = c.get("/overview" + Q + "&application=Test", headers=R).json()
    assert D(s["spend"]) == 24 and s["events"] == 1
    assert (
        c.get("/events" + Q + "&application=Test&history=true", headers=R).json()[
            "total"
        ]
        == 3
    )


def test_schema(db):
    names = {
        r["column_name"]
        for r in db.execute(
            "select column_name from information_schema.columns where table_schema='public'"
        )
    }
    assert not names.intersection(
        {
            "response",
            "prompt",
            "user_id",
            "email",
            "name_of_user",
            "prompt_text",
            "response_text",
            "end_user_id",
        }
    )


@pytest.mark.parametrize(
    "table", ["usage_events", "price_rows", "budgets", "audit_log", "priced_events"]
)
def test_append_only(db, table):
    with pytest.raises(psycopg.errors.RaiseException), db.transaction():
        db.execute("delete from " + table)


@pytest.mark.parametrize(
    "key,amount",
    [("errors", "49.056"), ("price", "3.60"), ("volume", "1.50"), ("mix", "-6.784")],
)
def test_story(c, key, amount):
    notes = c.get("/anomalies", headers=R).json()
    n = next(n for n in notes if D(n["delta"][key]))
    delta = n["delta"]
    assert (
        D(delta[key])
        == D(amount)
        == D(delta["change"])
        == sum(D(delta[k]) for k in ["errors", "price", "mix", "volume"])
    )
    if key == "mix":
        assert n["before"]["eval"] == [93, 100] and n["after"]["eval"] == [82, 100]
        assert (
            D(".95")
            < D(n["after"]["cost_per_success"]) / D(n["before"]["cost_per_success"])
            < 1
        )
    if key == "errors":
        assert n["end"] == "2026-12-14"
    if key == "volume":
        assert n["name"] == "Feature growth"


def test_reprice(c):
    q = dict(
        start="2026-11-29", end="2026-11-29", versions=["v1", "v2"], feature="Answers"
    )
    a, b = c.post("/reprice", headers=R, json=q).json()
    assert D(b["spend"]) - D(a["spend"]) == D("3.6")
    old = c.get(
        "/overview?start=2026-11-29&end=2026-11-29&feature=Answers", headers=R
    ).json()
    assert old["spend"] == a["spend"]


@pytest.mark.parametrize("case", ["overlap", "currency", "url", "review_by", "unit"])
def test_book(c, case):
    row = dict(
        provider="Northstar",
        model="Atlas Large",
        input_rate="1",
        output_rate="2",
        unit=1000,
        title="Demo",
        url="seed://illustrative",
        accessed="2026-09-01",
        review_by="2027-01-01",
    )
    book = dict(version="v3", currency="USD", effective_from="2026-10-01", rows=[row])
    if case == "currency":
        book["currency"] = "EUR"
    elif case != "overlap":
        del row[case]
    r = c.post("/price-book", headers=W, json=book)
    assert r.status_code == (409 if case == "overlap" else 422)


def test_budget(c, db):
    payload = dict(
        application="Notice Explainer",
        month="2026-12-01",
        amount="100",
        thresholds=[75],
    )
    r = c.post("/budgets", headers=W, json=payload).json()
    b = next(b for b in r["budgets"] if b["version"] == 2)
    store.check_alerts(db)
    alerts = [
        a
        for a in c.get("/budgets", headers=R).json()["alerts"]
        if a["budget_id"] == b["id"]
    ]
    assert len(alerts) == 1
    path = "/alerts/" + str(alerts[0]["id"]) + "/acknowledge"
    assert c.post(path, headers=W).status_code == 200
    assert c.post(path, headers=W).status_code == 409


def test_reconcile(c):
    result = c.post(
        "/reconciliations",
        headers=R,
        json=dict(
            start="2026-10-01",
            end="2026-10-31",
            invoice="1202.48",
            provider="Northstar",
        ),
    ).json()
    assert (
        D(result["gap"]) == -7
        and result["unpriced"] == 1
        and result["reasons"][:2] == ["Unpriced models", "Credits"]
    )


def test_quality(c):
    row = dict(
        id="new",
        application="Test",
        provider="Northstar",
        model="Atlas Large",
        day="2026-12-04",
        feature="Case",
        metric="eval_pass_rate",
        numerator=3,
        denominator=4,
        source="Eval",
    )
    c.post("/events/batches", headers=W, json=B)
    c.post(
        "/events/batches",
        headers=W,
        json=dict(
            key="qq",
            kind="quality",
            rows=[row, {**row, "id": "orphan", "day": "2026-12-05"}],
        ),
    )
    s = c.get("/overview" + Q + "&application=Test", headers=R).json()
    assert s["quality"]["eval_pass_rate"]["denominator"] == 4


def test_paging(c):
    one, two = [
        c.get("/events" + Q + "&limit=10&page=" + str(page), headers=R).json()
        for page in [1, 2]
    ]
    assert one["total"] == two["total"] == 9538
    assert len(set(r["id"] for r in one["rows"] + two["rows"])) == 20


def test_reverse_window(c):
    result = c.get("/overview?start=2026-12-03&end=2026-12-02", headers=R)
    assert result.status_code == 422 and "precede" in result.text


def test_csv_strings(c):
    row = {k: str(v) for k, v in E.items()}
    row["request_count"] = "2"
    fields = {k: k for k in row}
    report = c.post(
        "/imports",
        headers=W,
        json=dict(key="csv", rows=[row], mapping=fields, commit=True),
    ).json()
    assert report["accepted"] == 1
    result = c.get("/overview" + Q + "&application=Test", headers=R).json()
    assert D(result["spend"]) == 12 and result["requests"] == 2


def test_audit_link(c, db):
    prior = db.execute(
        "select entry_hash from audit_log order by id desc limit 1"
    ).fetchone()
    c.post("/events/batches", headers=W, json=B)
    last = db.execute(
        "select previous_hash,actor from audit_log order by id desc limit 1"
    ).fetchone()
    assert last["previous_hash"] == prior["entry_hash"] and last["actor"] == "writer"
