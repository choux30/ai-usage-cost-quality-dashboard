This is a cost estimation and quality analytics tool built on synthetic and imported usage records. It does not read prompts or responses by default, it is not a billing system, and a provider invoice always controls over an estimate produced here.

# Relay | AI usage cost and quality dashboard

**[Live demo](https://relay.kaseymerschoff.com/)** · Offline replay of saved synthetic results; the full service runs locally.

On December 5, the synthetic Benefits Navigator switched from Atlas Large to Atlas Small. The same 100 tasks cost **40% less**. Yet successful tasks fell from 90 to 56, and the price of one success fell just **3.6%**, from $0.1884 to $0.1817. A separate benchmark fell from 93 to 82 passes in 100 cases. The two measures answer different questions. One measures completion in the usage log. The other measures quality in a controlled test.

[Open the read-only demo](Relay.html) by saving the HTML file and opening it in a current browser. All data, scripts and fonts are embedded. The demo needs no account, credentials or network. On iOS a file preview may suppress scripts. Use a desktop browser for the offline file if that happens.

![Relay overview with a three-day spend spike and four linked findings](docs/overview.png)

## Two-minute tour

1. In **Overview**, open **Cost per success**. The default 28 days span November 28 through December 25, 2026. Dividing $1,688.703200 by 7,752 successful tasks yields $0.2178 at display precision. The comparison period is October 31 through November 27.
2. Open **Model switch** under **What changed**. Compare spend, successful tasks, eval passes and abstentions. Close the detail.
3. Select **Retry surge**, then **View events**. Across December 12–14 there are 720 event rows. Filter to errors for 360 rows representing 720 failed requests. Requests and rows differ because each error record bundles two attempts.
4. Return to **Overview**, select all applications and **28 days**, then open **Price book**. Compare v1 with v2. The same events would cost $100.80 more at v2 rates. The comparison leaves the recorded estimate intact.
5. Open **Reconciliation**. Northstar's October example has a $1,209.48 estimate and a $1,202.48 invoice. Inspect the one unpriced event. The synthetic invoice includes a $3 charge and a $10 credit.

## Run the full app on a Mac

Install Docker Desktop with Compose and Python 3.12 or newer. Start Docker Desktop. From the folder containing this README run these three commands.

```sh
python3 configure.py
docker compose up --build -d
open http://127.0.0.1:8000
```

On first start, allow time for PostgreSQL to initialize and the API to price the seed. Refresh if the first connection is early. Check progress with `docker compose logs dashboard`. Open [API documentation](http://127.0.0.1:8000/docs). The UI starts as a reader. To try a write, open **API access** and enter the local WRITER_KEY generated in the private .env file. Refresh to clear it. Stop with `docker compose down`. Data stays in the Docker volume.

This repository includes the offline demo. See [GitHub Actions](https://github.com/choux30/ai-usage-cost-quality-dashboard/actions/workflows/verify.yml) for the latest verification run. The build serves React and FastAPI from a single origin. For an eventual public demo, use a separate synthetic database and fresh reader credential, omit WRITER_KEY entirely and allow for cold starts. See [verification](docs/verification.md) and [deployment notes](docs/deployment.md).

## Five design decisions

1. **Price versions preserve history.** PostgreSQL rejects overlapping book intervals. Every priced event references one row and version. Use a complete new book for each date interval. The seed rates are invented and sourced to [the local fixture](backend/seeds/prices.json). For real rates, use a separate database and cite the published provider source.
2. **Cost per success leads.** Errors consume tokens. A cheaper model can also abstain more. Show the numerator and denominator, with evals alongside the estimate.
3. **Corrections append records.** A new event may supersede one active event. Triggers block changes to prior rows. Opaque keys support retries without storing user identities or content.
4. **Changes have a calculation.** Reprice prior non-error usage, scale for non-error request volume, attribute the remainder to mix and token size, then add the change in error cost. See the [formula and limits](docs/metric-definitions.md).
5. **The provider total controls.** A price comparison can explain a gap. It cannot establish what a provider charged.

React and TypeScript render the dashboard and CSV/JSON mapping. FastAPI validates requests and separates readers from writers. PostgreSQL stores events, price versions, quality records and a materialized daily rollup. SQL joins daily eval counts using the same dimensions as usage. Python Decimal computes charges. The browser uses decimal.js for money and ordinary coordinates for plots. The app draws on earlier React, eval, ETL, accessibility and deadline-tracking work. Token accounting, a versioned price registry, cost-quality comparisons, budget forecasting and reconciliation are specific to this project.

## What the numbers mean

| Metric | Calculation and window | When to be careful |
| --- | --- | --- |
| Spend | Sum rounded event costs in the selected UTC dates | Unpriced events appear separately |
| Success rate | Successful final tasks / identified tasks in the same window | Any missing task ID suppresses the rate |
| Cost per success | All spend / successful tasks in the window | Missing IDs, incomplete prices or no successes suppress it |
| Eval pass rate | Sum of passes / sum of cases on matching usage days | Sample composition may shift |
| Burn | Month-to-date priced usage / applicable monthly limits | Missing imports can understate usage |
| Projection | Month-to-date spend / elapsed days × calendar days in month | A spike or partial month makes the estimate less representative |

## Failure modes and evidence

| Risk | Guardrail | Verification |
| --- | --- | --- |
| Floating point or rounding drift | Decimal rates and one half-up rounding step per event | test_reference, test_no_binary_money |
| Historical costs silently change | Nonoverlapping effective windows and separate comparison endpoint | test_book, test_edges, test_reprice |
| Unknown models look free | Unpriced count and a missing unit cost | test_missing, test_reconcile, test_unit |
| Rates lose denominators | Validate positive case counts and join exact days | test_quality, test_unit |
| Repeated imports inflate spend | Unique batch and event IDs, serialized writes | test_replay, test_mapping |
| Corrections hide history | Append-only records and a supersession link | test_corrections, test_append_only |
| A spike is just a flag | Four additive terms and linked raw events | test_story, Evidence path |
| Estimates mistaken for billing | Synthetic label, signed difference, invoice-first checklist | test_reconcile, Evidence path |
| Data or write access leaks | Field allowlists and two access levels | test_schema, test_validation, test_reader |

The 44 golden cases use an independent rational-arithmetic reference. All four planted changes reconcile exactly at six-decimal precision, and the example invoice gap is −$7. These results verify arithmetic on synthetic scenarios. They provide no evidence of savings on production workloads. Real usage would still produce estimates, and the provider invoice controls.

## Project map

- [API and storage](backend/app) · [Schema migration](backend/migrations) · [Seed and expected findings](backend/seeds)
- [Interface](frontend/src) · [Browser tests](frontend/tests) · [Accounting and integration tests](backend/tests)
- [Import and API guide](docs/imports.md) · [Threat model](docs/threat-model.md) · [Evidence and limitations](docs/verification.md)

The project excludes provider credentials, content capture, billing, automated model switching, currency conversion, outbound alerts and composite health scores. Third-party notices are included in [docs/licenses](docs/licenses).
