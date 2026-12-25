# Local API and import guide

Use the full application for writes. In **Import**, choose usage or quality, load a CSV or JSON array and select **Map columns**. The dropdown next to each target gives its source. Asterisks flag required targets. Skip everything else. Use **Validate rows** to review counts and reasons, then commit accepted rows. Repeating a file adds zero events. The offline precheck covers basic fields only.

Start with [usage.csv](usage.csv) or [quality.csv](quality.csv). The usage example adds a separate application. Use matching provider, model, application, feature and day in the quality file. Convert other eval exports to these daily counts first. A daily pass rate of 93% with no case count is insufficient.

- Use opaque record IDs and unique, stable batch keys. Never reuse a key for a changed payload. Duplicate IDs are skipped even when values differ. Submit a new ID and its predecessor in supersedes for a correction. Commit the predecessor first.
- Send ISO 8601 timestamps with time zones. Token counts and request counts represent the whole event. Use flat columns and at most 5,000 records per batch. Labels and keys are constrained. Do not include people, prompts or responses in values, headers or filenames.
- API calls use X-API-Key. Send currency amounts and rates as decimal strings. The local OpenAPI page documents all input fields.

## Endpoints

| Route | Access | Use |
| --- | --- | --- |
| GET /overview, /timeseries, /breakdowns, /events | Reader | Supply start and end, optional application, feature, provider and model. Use by for breakdowns. Event pages support page, limit, history, status and unpriced. |
| GET /snapshot, /anomalies, /price-book, /price-book/versions, /budgets, /imports | Reader | Retrieve dashboard records |
| POST /reprice | Reader | Send a date range and a versions array with two labels |
| POST /reconciliations | Reader or writer | Supply provider, start, end and invoice. Saving requires a writer and save=true. |
| POST /events/batches | Writer | Send key, kind (usage or quality) and rows |
| POST /imports | Writer | Add mapping from target fields to source headers and commit=false or true |
| POST /budgets, /alerts/{id}/acknowledge | Writer | Set a monthly version starting on the first or acknowledge a recorded alert |
| POST /price-book | Writer | Register a complete dated USD price schedule |

For a real book, use an isolated database with DEMO_SEED=0. Populate a complete version for every provider and model before importing events. Use a finite end for each version to allow later versions. The database rejects overlapping schedules. Adding a later book does not modify already imported unpriced rows. Correct them with new superseding events after a price is available, or use a comparison.

Example request body for POST /price-book. Replace every example field with verified metadata. The sample URL is a placeholder.

```json
{"version":"example-01","currency":"USD","effective_from":"2027-01-01","effective_to":"2027-02-01","rows":[{"provider":"Example","model":"Demo","input_rate":"1.2","cached_rate":"0.3","output_rate":"4.8","unit":1000000,"title":"Example tariff","url":"https://example.org/prices","accessed":"2026-12-25","review_by":"2027-01-15"}]}
```
