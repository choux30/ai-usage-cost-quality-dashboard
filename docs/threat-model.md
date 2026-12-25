# Threat model and operating scope

Relay is a single-workspace review build. Anyone with a reader key can inspect all event metadata, price citations and imported quality aggregates. The browser bundle necessarily contains the reader key. Use a clean synthetic database for demonstrations. Never expose private metadata through a public reader.

| Concern | Control | Residual limit |
| --- | --- | --- |
| Prompt or identity disclosure | No prompt, response or user fields. Strict input schema, browser mapping and allowlisted fields. | An opaque ID or label could still contain sensitive text. Sanitize files before loading. |
| Unauthorized changes | Separate writer key. Local Compose binds to loopback. Browser key held in memory. | Shared keys cannot provide user attribution. A writer can submit incorrect data. |
| Duplicate charges | Stable event and batch IDs. Writes use a transaction-scoped advisory lock. | A source that changes IDs can double-count work. |
| Historical edits | Append-only triggers, supersession references, chained audit digests | A database administrator can change the schema or rewrite history. No external audit anchor. |
| Expensive requests | Import row cap and paged event explorer | Snapshot and repricing read broad slices. No multi-tenant isolation, request throttling or ingress byte limit. |
| Incorrect attribution | Matching daily dimensions, separate eval denominators, explicit unpriced counts | Benchmarks measure their own sample. Operational success does not imply answer correctness. |

Use local files with a trusted browser. Never paste a provider API key. A public deployment needs HTTPS, rate and body limits, secret management and synthetic-only storage. Disable writer credentials for that deployment. For internal use, implement authenticated access, least-privilege database roles, backups and retention before handling sensitive or production data.
