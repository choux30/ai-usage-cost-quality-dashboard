import os
import secrets
from contextlib import asynccontextmanager
from decimal import Decimal as D
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from seeds.demo_dataset import seed

from . import store as s
from .schemas import (
    Batch,
    Book,
    Budget,
    Import,
    Invoice,
    Page,
    Report,
    Reprice,
    Totals,
    Window,
)


@asynccontextmanager
async def lifespan(app):
    if not os.getenv("READER_KEY") or os.environ["READER_KEY"] == os.getenv(
        "WRITER_KEY"
    ):
        raise RuntimeError("Configure distinct reader and writer credentials")
    with s.connect() as db:
        s.migrate(db)
        if os.getenv("DEMO_SEED", "1") == "1":
            seed(db)
    yield


def role(x_api_key: str = Header(default="")):
    for r in ["writer", "reader"]:
        if x_api_key and secrets.compare_digest(
            x_api_key.encode(), os.getenv(r.upper() + "_KEY", "").encode()
        ):
            return r
    raise HTTPException(401, "A valid API key is required")


def writer(r=Depends(role)):
    if r != "writer":
        raise HTTPException(403, "Writer key required")


def db_session():
    with s.connect() as db:
        yield db


DB = Depends(db_session)
app = FastAPI(
    title="Relay • AI usage analytics", lifespan=lifespan, dependencies=[Depends(role)]
)


@app.exception_handler(ValidationError)
@app.exception_handler(RequestValidationError)
async def invalid(req: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content=dict(
            code="validation",
            detail="; ".join(
                ".".join(str(x) for x in e["loc"]) + " " + e["msg"]
                for e in exc.errors()
            ),
        ),
    )


@app.exception_handler(HTTPException)
async def problem(req: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content=dict(code=f"http_{exc.status_code}", detail=exc.detail),
    )


@app.middleware("http")
async def stamp(req, call_next):
    response = await call_next(req)
    response.headers.update(
        {
            "X-Engine": "1.0",
            "X-Seed": "90d.1" if os.getenv("DEMO_SEED", "1") == "1" else "off",
            "Cache-Control": "no-store",
        }
    )
    return response


@app.get("/snapshot")
def snapshot(db=DB) -> dict:
    return s.snapshot(db)


@app.post("/events/batches", dependencies=[Depends(writer)])
def batches(b: Batch, db=DB) -> Report:
    return Report(**s.ingest(db, b))


@app.post("/imports", dependencies=[Depends(writer)])
def imports(b: Import, db=DB) -> Report:
    return Report(**s.ingest(db, b))


@app.get("/imports")
def history(db=DB) -> list[dict]:
    return db.execute(
        "select * from import_batches order by created_at desc limit 100"
    ).fetchall()


@app.get("/overview")
def overview(q: Window = Depends(), db=DB) -> Totals:
    return Totals(**s.summary(s.window(s.daily(db), **q.model_dump())))


def groups(db, q, by):
    data = {}
    for row in s.window(s.daily(db), **q.model_dump()):
        data.setdefault(row[by], []).append(row)
    return [{by: k, **s.summary(v)} for k, v in sorted(data.items())]


@app.get("/breakdowns")
def breakdowns(
    by: Literal["application", "provider", "model", "feature"] = "application",
    q: Window = Depends(),
    db=DB,
) -> list[dict]:
    return groups(db, q, by)


@app.get("/timeseries")
def series(q: Window = Depends(), db=DB) -> list[dict]:
    return groups(db, q, "day")


@app.get("/events")
def events(
    q: Window = Depends(),
    status: Literal["success", "error", "abstained"] | None = None,
    unpriced: bool = False,
    history: bool = False,
    id: str | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=200),
    db=DB,
) -> Page:
    table = "history" if history else "current_events"
    sql = " from " + table + " where day between %s and %s"
    params: list = [q.start, q.end]
    for k, v in dict(
        application=q.application,
        provider=q.provider,
        feature=q.feature,
        model=q.model,
        status=status,
        id=id,
    ).items():
        if v:
            sql += " and " + k + "=%s"
            params.append(v)
    if unpriced:
        sql += " and cost is null"
    total = db.execute("select count(*) n" + sql, params).fetchone()["n"]
    rows = db.execute(
        "select *" + sql + " order by occurred_at desc,id desc limit %s offset %s",
        params + [limit, (page - 1) * limit],
    ).fetchall()
    return Page(rows=rows, total=total)


@app.get("/anomalies")
def anomalies(db=DB) -> list[dict]:
    return s.anomalies(db, s.daily(db))


@app.get("/price-book")
@app.get("/price-book/versions")
def book(db=DB) -> list[dict]:
    return s.book(db)


@app.post("/price-book", dependencies=[Depends(writer)])
def add_book(b: Book, db=DB) -> dict:
    s.add_book(db, b)
    return dict(version=b.version)


@app.post("/reprice")
def reprice(q: Reprice, db=DB) -> list[dict]:
    prices = s.book(db)
    rows = db.execute(
        "select * from current_events where day between %s and %s", (q.start, q.end)
    ).fetchall()
    selected = s.window(rows, **q.model_dump(exclude={"versions"}))
    results = []
    for v in q.versions:
        if v not in {p["version"] for p in prices}:
            raise HTTPException(404, "Unknown version")
        costs = [
            s.price(r, s.select(prices, r["day"], r["provider"], r["model"], v))
            for r in selected
        ]
        priced = [c[-1] for c in costs if c]
        results.append(
            dict(
                version=v,
                spend=sum(priced, D(0)) if priced else None,
                unpriced=len(costs) - len(priced),
            )
        )
    return results


@app.get("/budgets")
def budgets(db=DB) -> dict:
    return dict(
        budgets=s.budgets(db),
        alerts=db.execute("select * from alerts order by id desc").fetchall(),
    )


@app.post("/budgets", dependencies=[Depends(writer)])
def change_budget(b: Budget, db=DB) -> dict:
    s.set_budget(db, b)
    return budgets(db)


@app.post("/alerts/{id}/acknowledge", dependencies=[Depends(writer)])
def acknowledge(id: int, db=DB) -> dict:
    s.lock(db)
    row = db.execute(
        "update alerts set acknowledged_at=now() where id=%s and acknowledged_at is null returning *",
        (id,),
    ).fetchone()
    if not row:
        raise HTTPException(409, "Alert missing or already acknowledged")
    s.audit(db, "acknowledge", dict(id=id))
    return row


@app.post("/reconciliations")
def reconcile(q: Invoice, db=DB, r=Depends(role)) -> dict:
    if q.save:
        writer(r)
    return s.invoice(db, **q.model_dump())


web = Path(__file__).resolve().parents[2] / "frontend/dist"
if web.is_dir():
    app.mount("/", StaticFiles(directory=web, html=True), name="web")
