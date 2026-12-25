# Measurement rules

All windows are inclusive UTC calendar days. Price intervals include their start and exclude their end. Version v1 ends as v2 starts on November 30, 2026. Each aggregate lists the versions contributing priced events.

## Prices

Input tokens include cache hits. Subtract hits once, multiply each token class by its unit rate and divide by 1,000 or 1,000,000 as recorded. A missing cached rate falls back to the input rate. A missing count means no known cache hits. Add unrounded components, then round once per event to six USD decimals, half up. Sum those rounded charges. Three half-microdollar events produce $0.000003 instead of the $0.000002 obtained by rounding once at the end. Display cents and four-decimal unit costs can make visible subtotals differ. Error rows and abstentions incur their recorded usage. Token fields already cover all calls in the row.

One example from Notice Explainer uses 10,500 inputs, including 1,000 cached, plus 2,400 outputs. The calculation is (9,500 × 12 + 1,000 × 4 + 2,400 × 36) / 1,000,000 = $0.204400. On December 12 the feature made 240 extra failed calls at the same cost, adding $49.056000.

## Outcomes and quality

For each UTC day, application, feature, provider, model and opaque task ID, use the latest event by time then descending event ID. Only final success counts. A retry that finishes successfully contributes its full cost and one success. A task spanning models or midnight counts in both slices. Import one terminal status per task within this convention. A row without a task ID contributes cost but makes the success rate and cost per success unavailable for its slice.

Quality records are daily observations. Sum each numerator and denominator separately before division. The shared key includes day, application, feature, provider and model. A missing benchmark produces N/A. A benchmark without matching usage remains stored outside the usage summary. A rating numerator is total points, up to five per rating. Citation coverage uses covered cases divided by eligible cases. Operational errors use failed requests over requests. Operational abstention uses final abstentions over tasks. Imported error and abstention observations remain separate in API quality data. Latency uses nearest-rank p50 and p95 over event rows with latency, without weighting by request count.

## Changes

For one application and feature, let A and B be non-error spend before and after. Let R be the old non-error events priced at the new rates. Let n and m be the non-error request counts.

- Price = R − A.
- Volume = R × (m − n) / n, rounded to six decimals. With no baseline calls, allocate new usage to the residual.
- Mix and token size = B − R − volume.
- Errors = current error spend − previous error spend.

The four terms telescope to the spend change. Rules compare consecutive days with priced activity and one serving route per day. Mixed-route days are skipped to avoid attributing one model's spend to another. Error spend must rise by more than half of prior spend with a rising error rate. The signal alone cannot establish why a production request failed. Price changes trigger at 5% of prior spend. A model change carries a quality warning if both pass rate and spend fall. Doubling task volume at the same unit cost and eval counts indicates growth. Other volume increases above the prior spend are also noted. The December 18 launch first qualifies on December 19.

A budget threshold is recorded once per version when observed burn reaches or exceeds it. Re-crossing on that same version does not send a second alert. The monthly average projection assumes missing days through the dataset cutoff have no additional recorded spend. Reconciliation computes invoice minus estimate, divided by invoice for the percentage. A zero invoice has no percentage.
