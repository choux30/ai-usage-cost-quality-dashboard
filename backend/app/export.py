"""Create only from a clean, synthetic database."""

import json
import sys

from seeds.demo_dataset import seed

from .store import connect, migrate, snapshot

with connect() as db:
    migrate(db)
    seed(db)
    if db.execute(
        "select 1 from usage_events where source!='seed' union all select 1 from import_batches"
    ).fetchone():
        raise ValueError("Use a clean demo database")
    data = snapshot(db, True)
    print(
        len(data["events"]),
        [(r["name"], r["delta"]) for r in data["notes"]],
        data["invoices"],
    )
    json.dump(data, open(sys.argv[1], "w"), default=str, separators=(",", ":"))
