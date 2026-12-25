# Verification record

Local checks on December 25, 2026 used Python 3.12, PostgreSQL 16.2, Node 24 and headless Chromium. The combined application was served locally by Uvicorn. The offline demo was also opened directly from disk.

| Check | Result |
| --- | --- |
| Empty database migration and seed | Passed. 90 days, 27,651 event rows, three applications, four priced models, one intentionally unpriced legacy model |
| Python tests | 119 passed, including 44 golden cases. The test environment reported two deprecation warnings. |
| Code checks | Ruff, mypy on app, TypeScript strict checking and Prettier checks passed |
| Browser tests | Seven tests passed against the API build and the same seven passed against the offline build |
| Accessibility | axe-core reported zero violations on the default states of the eight views. Tested keyboard date and application selection, dialog dismissal and chart table path. Inspected 1400px and 390px widths. |
| Pending | Docker Compose runtime, hosted CI, logged-out deployment, physical iPhone, VoiceOver and manual zoom. Automated checks cannot establish full accessibility. |

## Reproducible changes

The expected findings were recorded before executing the seed. These are day-over-day changes in USD for each affected feature, with zero residual at six decimals.

| First comparison | Application and feature | Volume | Mix and size | Price | Errors | Total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Nov 30 | Support Copilot, Answers | 0 | 0 | 3.600 | 0 | 3.600 |
| Dec 5 | Benefits Navigator, Eligibility | 0 | −6.784 | 0 | 0 | −6.784 |
| Dec 12 | Notice Explainer, Explanations | 0 | 0 | 0 | 49.056 | 49.056 |
| Dec 19 | Support Copilot, Summaries | 1.500 | 0 | 0 | 0 | 1.500 |

The December 12 surge lasted three days. Growth followed the December 18 launch. The independent price reference uses exact fractions and integer rounding. It never imports the engine. The committed fixtures are the regression gate. Review any changed expected amount before merging.

## Re-run

Use a disposable, empty PostgreSQL database. Set DATABASE_URL, READER_KEY and WRITER_KEY to distinct local values as appropriate. Use the same reader credential for the web build. Keep DEMO_SEED=1.

1. From backend run `python -m pip install '.[test]'`, then `python -m pytest -q`, `ruff check app tests seeds` and `mypy app --ignore-missing-imports`.
2. From frontend run `npm ci`, `npm run lint`, `npm run build` and `npx playwright install chromium`.
3. From backend start `python -m uvicorn app.main:app --port 8000`. In a second terminal from frontend, with the writer key available to Playwright, run `npm test`. For an offline pass set RELAY_URL to the full local file URL for Relay.html before running the browser suite.

## Screenshots

![Overview with cost, quality and four findings](overview.png)

![Daily chart table with counts and versions](table.png)

![Model switch showing spend down 40 percent and unit cost down 3.6 percent](switch.png)

![October reconciliation showing a seven-dollar gap](invoice.png)
