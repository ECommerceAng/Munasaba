# AI brief and workflow audit

Reviewed on 13 December 2026 against `C:/Users/user/Downloads/Smart_Event_Planning_Ecommerce_Project_Brief-v2.docx`, section 8, features 1–21. The related RFQ, inventory, contract and event-management workflows were included in the existing cycle regression suite.

## Result and limits

The application has entry points and implementations for the 21 AI areas, but feature 19 is only partially implemented against the brief: equipment pricing uses comparable catalog prices, reservations and limited history; a corresponding pricing advisor for service providers was not found. Verified seasonal market data is also unavailable. The application correctly avoids inventing seasonal demand, but this is a limitation rather than full implementation of the requested forecasting.

507 automated tests passed in 58 files using `npm.cmd run test:cycle`. These are application, component, service and validation tests with controlled API/model responses; they do not mean that all 21 features were manually completed against live accounts. Production build passed with existing bundle/CommonJS warnings.

## Problems found and resolved

1. **Wrong product kind in recommendations.** A real browser request for ten round tables returned round ottomans. Matching now checks equipment kind rather than accepting a common adjective such as “round.” This shared matcher also supports the design and visual-search matching paths.
2. **Explicit request quantity lost.** The same live request described ten tables but returned quantity one. Explicit English/Arabic numeric quantities now override placeholder model quantities while respecting the form minimum. Separate quantities for chairs and tables stay separate; guest counts and prices are not treated as equipment counts.
3. **Analysis history full.** `aiSessions` contained 100 records. With the user's explicit approval, exactly ten oldest dated records belonging to test account **Cycle Customer**, ID 25, were backed up and deleted. No other account was modified. The resource contained 90 records immediately afterward. The real browser recommendation subsequently saved successfully. Capacity remains finite and can fill again.
4. **Hosted image analysis timed out too early.** A live hosted vision response succeeded after approximately 104 seconds, while the application previously timed out after 45 seconds. Hosted image requests now have a bounded 180-second timeout; text requests retain 45 seconds. Matching proxy limits were added. Automated tests verify both the slower successful image response and the shorter text timeout.
5. **Saved currency indicator could disagree with prices.** The live navbar showed JOD while AI result prices used the saved USD preference. Each currency option now explicitly reflects the active preference, including the initial render. No rates or stored product prices were changed. This final selector change was build-checked, not rechecked manually in the browser.

## Live evidence

- Ollama tags returned HTTP 200; installed models included `qwen3.5:4b` and `gemma3:4b`.
- Local text inference returned valid structured output in approximately 5.5 seconds.
- Local vision inference identified the public catalog folding-chair image in approximately 4.1 seconds.
- Hosted NVIDIA text inference returned structured output in approximately 1 second.
- Hosted vision returned structured output in approximately 104 seconds. This established the timeout problem; it was a transport/vision check using a catalog image, not a full room-layout quality assessment.
- Hosted image generation returned HTTP 200, one artifact, `SUCCESS`, in approximately 5.4 seconds.
- After the matching/quantity fixes, the real customer browser request showed **Apex Round Table**, quantity **10**, stock checked from the catalog, a product-details link preserving the quantity, and an Add to cart action. Its analysis appeared in recent history without the earlier retry warning. The existing customer cart was not changed by this manual check.
- Six additional live requests used the application's actual prompts and parsers: schedule, feasibility, layout, risks, sustainability and budget. All six returned HTTP 200 and parsed successfully. They used synthetic event data and wrote no server records. Full results are in [ai-brief-live-results.json](./ai-brief-live-results.json).

## Feature-by-feature coverage

“Automated” below means source/workflow review and the existing regression tests, not a separate live browser run of that entire feature.

| Brief | Feature and practical next action | Evidence / qualification |
| --- | --- | --- |
| 1 | Event Designer → real catalog offers → cart or event requirements → save design | Automated parsing, matching and action review; shared equipment matcher corrected. Individual full live design not rerun. |
| 2 | Room Scanner → photo/video frames → placement suggestions → catalog offers → save | Automated scanner/video validation; live hosted vision and generated-image transports verified. Room capacity/placement remain estimates requiring review. |
| 3 | Equipment Recommendation → stock/prices → product details/cart/requirements | Real browser run verified after fixing kind and quantity; automated stock and stale-result checks passed. |
| 4 | Smart Offer Comparison → explanations for selected products → details/cart | Automated completeness, prices, stock, ratings and result-context tests passed. Explanations can fall back to clearly identified verified catalog facts. |
| 5 | Budget Planner → allocation and alternatives → save budget in event | Actual prompt/parser live check passed; automated exact totals, categories and validation passed. |
| 6 | Shopping Assistant → search → choose → adjust quantity → cart/requirements → checkout/payment navigation | Automated natural-language actions, confirmation, current-stock recheck and permissions passed. No live purchase was placed during this audit. |
| 7 | Rental Advisor → buy/rent comparison including duration/fees → available offers | Automated rental quote/calculation and advisor coverage passed. Final checkout still rechecks availability. |
| 8 | Availability Assistant → date/quantity checks → alternatives or split across companies | Automated overlapping reservations, current availability and split-offer checks passed. No new live reservation was placed. |
| 9 | Seller Assistant → photo draft → owner reviews → apply → publish through normal form | Automated ownership, draft/history and application checks passed; local vision transport verified. No product was published. |
| 10 | Product Image Enhancer → background/lighting/clarity preview → approve selected image | Automated image-processing/background and application checks passed. Uses local photo processing/background removal; no separate live quality comparison was performed in this audit. |
| 11 | Equipment Condition Checker → visible findings → owner confirms condition | Automated photo/result and owner-review checks; local vision transport verified. It does not certify equipment safety or hidden damage. |
| 12 | Package Builder → owned catalog → edit items/price → draft/publish | Automated catalog IDs, quantities, dates, capacity, budget, ownership and invalid-model responses passed. No live package was published. |
| 13 | Schedule Generator → editable agenda → save into chosen event | Actual prompt/parser live check passed; new integration test verifies no save before review and correct event/history targets afterward. |
| 14 | Customer Support → policy/status guidance → relevant page/action | Automated role-scoped assistant/policy/action coverage reviewed. No autonomous payment or order-state mutation is delegated to the model. |
| 15 | Visual Product Search → uploaded image → catalog matches → product/cart | Automated matching and photo validation; local vision transport verified; shared kind matcher corrected. No separate full live visual-search request was run. |
| 16 | Feasibility Analyzer → budget/resource issues → save analysis history | Actual prompt/parser live check passed; new workflow test verifies history save without overwriting the event. Suggestions are preliminary, not booking guarantees. |
| 17 | Venue Layout Optimizer → computed floor plan and guidance → save to event | Actual prompt/parser live check and new event/history-save integration test passed. Layout dimensions/capacity have deterministic bounds. |
| 18 | Contract & Quote Analyzer → real offers/agreements or supplied document → cost/terms comparison | Automated document normalization, costs, permissions and response parsing passed. It is advisory and does not alter contracts. No live legal document was submitted. |
| 19 | Dynamic Pricing Advisor → recommendation → supplier approval | **Partial:** equipment catalog reference, rental-period availability and historical counts exist. Service-provider pricing UI and verified seasonal/demand forecasting remain missing/limited. |
| 20 | Risk & Contingency Planner → mitigation/backup plan → save event risks | Actual prompt/parser live check and new save-to-event integration test passed. |
| 21 | Sustainability Advisor → reuse/energy/waste actions → save event plan | Actual prompt/parser live check and new event/history-save integration test passed. Supplier environmental claims still require evidence. |

## Reproduce and recover

- `npm.cmd run test:cycle`
- `npm.cmd run build`
- With the dev server running: `node preview/ai-brief-live-check.cjs` (six synthetic AI requests, no API record writes).
- Deleted test history backup: [ai-sessions-cycle-customer-backup-2026-12-13.json](./mockapi/ai-sessions-cycle-customer-backup-2026-12-13.json). Contains the ten original records and the exact successfully deleted IDs. No automatic retention/deletion behavior was introduced.
- Existing Ollama model selections and the simulated payment/order/provider update logic were preserved.
