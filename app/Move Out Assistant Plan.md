Plan a hackathon prototype that turns photos of household furniture into a practical move-out recommendation. The user should be able to compare moving, municipal disposal, private removal, selling, giving away, and recycling before a deadline.

# In scope

- Start with one uploaded photo and identify each visible piece of furniture. Design the data model so later versions can combine several photos without double-counting items.

- Require a quick inventory review after image analysis and before any cost calculation. Present detected furniture as numbered, editable item cards rather than requiring precise image regions. Show each item’s proposed type, confidence, assumed dimensions, and condition; let the user edit, add, or remove items. Ask a targeted follow-up only when uncertainty or a measurement can change eligibility, fee, resale value, or the recommended plan.

- Deliver one polished Meguro path within the 3.5-hour build. Keep the municipality model data-driven and schema-ready for Shibuya and Minato, but populate those additional wards only after the Meguro flow works end to end. Moves may have destinations anywhere within Tokyo’s 23 wards. Each ward is a versioned data package with official source links and verification dates, so adding another ward loads validated graph data without changing core application logic.

- For each item, estimate municipal disposal cost, recycling route, resale price range, and low, medium, or high sell and giveaway likelihood. Use a transparent heuristic based on category, dimensions, condition, brand, age or original price when known, pickup difficulty, and days remaining. Explain the factors and generate item-specific marketplace search links for live validation.

- End the MVP with actionable instructions and current official links. Show the correct booking route, fee or sticker guidance, preparation steps, deadlines, and marketplace or reuse suggestions, but do not pre-fill or submit reservations, listings, quote requests, or payments.

- Estimate a low, expected, and high cost for moving all selected items to the destination. The estimate should show its assumptions and use item volume, distance, origin and destination access, elevator availability, carry distance, date, and seasonal demand.

- Ask the user to prioritize saving money, minimizing effort, or a balanced result. Treat the move-out deadline and legal eligibility as hard constraints, exclude plans that cannot meet them, then rank complete and hybrid plans using the selected priority. Show the tradeoffs behind the recommendation.

- Use Nebius Token Factory models for image understanding and language reasoning.

- Use Neo4j for the relationship-heavy rules and decision context. Municipality nodes connect to versioned disposal rules, item categories, size bands, fee schedules, sticker combinations, booking channels, exceptions, providers, destinations, and evidence sources. A new ward should be supported by loading validated nodes and relationships against this shared schema.

- Time-box the MVP to 3.5 hours. A working Meguro recommendation is the release gate; Shibuya, Minato, richer data, and visual polish are cut first if integration slips.

# Parallel implementation tracks

Both AI workstreams begin after the project is in Git with a shared scaffold, data contracts, fixtures, lint and test commands, and integration instructions. Each AI works in a separate branch or worktree and integrates through reviewed commits.

## Track A — Product experience and Nebius vision

- Build image upload and Nebius Token Factory image analysis.

- Convert model output into the shared detected-inventory contract.

- Build the mandatory inventory review, location, destination, deadline, access, and priority screens.

- Render per-item options, complete and hybrid plan comparisons, explanations, and official links.

- Use shared fixtures until the Track B service is connected.

## Track B — Neo4j data and decision engine

- Define the versioned graph schema and loader, then seed the smallest useful Meguro dataset for the demo. Include Shibuya and Minato loader stubs or sample records only if the Meguro integration is already passing.

- Load official rules, fees, size thresholds, sticker or payment methods, exclusions, booking routes, and source evidence.

- Implement disposal, resale, giveaway, recycling, and moving-cost estimates.

- Exclude invalid or late plans, score valid complete and hybrid plans from the user’s priority, and return evidence for each result.

- Test the engine independently with the same fixtures used by Track A.

## Shared contracts and merge gates

- Agree on three versioned payloads before parallel work: detected inventory, decision request, and recommendation result.

- Keep the graph implementation behind a stable service boundary so the application does not depend on Cypher details.

- Merge first when both tracks pass contract tests with fixtures, then run one end-to-end Meguro case before adding the two additional ward data packs.

# Technical approach

- Use one TypeScript and Next.js repository. Next.js route handlers provide the server boundary; shared Zod schemas define the three integration payloads.

- Use the OpenAI JavaScript SDK with Nebius Token Factory’s compatible base URL and a vision-capable model selected from the live catalog. Require schema-constrained inventory output and keep the API key server-side.

- Use Neo4j AuraDB through the official JavaScript driver. Keep Cypher, loaders, ward data, and scoring logic in server-only modules behind the decision-service interface.

- Organize the repository by shared contracts, product and vision, decision engine, ward data, and test fixtures so the two workstreams can change separate areas with minimal overlap.

- Leave package manager and hosting choices to repository setup unless the selected environment imposes a constraint.

# Neo4j document addition and retrieval demo

## Documents to ingest

- `meguro-bulky-waste-procedure.md`: a curated snapshot of Meguro’s official bulky-waste guidance, including eligibility, advance reservation, sticker or payment steps, collection preparation, the official URL, and a verification date.

- `meguro-bulky-waste-fees.md`: a curated snapshot of the official item and size-band fee information needed by the known demo inventory. Keep the demo dataset intentionally small and record the source URL and verification date.

- `moving-estimate-method.md`: an internal methodology document containing the low, expected, and high moving-cost assumptions. Label it as an estimate, not municipal guidance.

- `resale-giveaway-method.md`: an internal methodology document explaining the transparent resale and giveaway heuristic. Label it as an estimate and link generated marketplace searches separately.

The first two documents are required for the demo. The two methodology documents are useful if time remains, but must not delay the official-source path.

## Graph representation

- Add each file as a `SourceDocument` node with `id`, `title`, `sourceType`, `url`, `ward`, `verifiedAt`, and a content hash.

- Split it into small `SourceChunk` nodes connected by `HAS_CHUNK` and `NEXT_CHUNK` relationships. Store the excerpt text and section label on each chunk.

- Connect supporting chunks to extracted `DisposalRule`, `FeeRule`, `BookingChannel`, `StickerMethod`, `SizeBand`, and `ItemCategory` nodes with `SUPPORTS` relationships. Connect those domain nodes to `Ward` and the applicable category or size band.

- Make ingestion idempotent by merging on stable document and chunk IDs. Re-running the seed command should update changed content without duplicating nodes.

## What the demo shows

1. Run `npm run neo4j:seed` and show a compact result such as documents added or updated, chunks stored, and rules linked.

2. Optionally show the resulting document, chunk, and rule path in Neo4j Browser if it is already open; do not make the application depend on this manual step.

3. Upload the known furniture photo, review the numbered inventory, and request a recommendation.

4. Retrieve the matching rule through the graph path for the selected ward, item category, and size band. Return the fee, sticker or booking instructions, evidence excerpt, document title, official URL, and verification date.

5. Display that provenance in an expandable “Why this recommendation?” panel so the judge can see that the source document was retrieved and used.

Use deterministic graph traversal for the required demo. Vector embeddings and semantic chunk search are optional only after the add-and-retrieve path works; structured ward, category, and size inputs make graph traversal faster to implement and easier to verify.

# 3.5-hour execution plan

## Milestone check-ins

Each check-in is capped at two minutes: show the artifact or command, mark it green or red, name the single biggest risk, and decide the next correction. If a milestone is red, spend at most ten minutes correcting it before applying the listed scope cut.

- **M0 — 0:20, foundation:** repository runs locally; contracts parse the shared fixture; both worktrees or branches exist. **If red:** do not split yet; fix the scaffold and contracts first.

- **M1 — 0:55, product slice:** Track A can render and edit the fixture inventory from the upload flow. **If red:** keep the fixture path and postpone live vision wiring until the basic review screen works.

- **M2 — 1:10, Neo4j document proof:** Track B’s seed command adds the two required official-source documents without duplicates, and a test query retrieves a rule plus its source chunk. **If red:** reduce to one Meguro procedure document, one furniture category, and one fee rule; do not remove provenance.

- **M3 — 1:35, track handoff:** Track A produces a valid decision request and Track B produces a valid recommendation result using the frozen contracts. **If red:** correct contract mismatches immediately and cut Shibuya, Minato, embeddings, and optional methodology documents.

- **M4 — 2:20, end to end:** reviewed inventory reaches Neo4j and the UI displays a Meguro recommendation with retrieved source evidence. **If red:** switch vision to the known fixture, but retain the real Neo4j document retrieval.

- **M5 — 2:55, demo complete:** move, dispose, and sell or give-away options appear with priority-aware recommendation, assumptions, official instructions, and search links. **If red:** simplify styling and hybrid plans; preserve the three-way comparison and evidence panel.

- **M6 — 3:25, release candidate:** clean restart succeeds, actual Nebius and Neo4j calls have each been exercised, focused tests pass, and the two-minute presentation path is rehearsed. **If red:** freeze code and repair only the first failing step in the demo path.

## 0:00–0:20 — Shared foundation

- Initialize Git and the Next.js TypeScript app, add lint and test commands, and document required Nebius and Neo4j environment variables.

- Define the three Zod contracts and one shared fixture before splitting work.

- Create separate worktrees or branches for Track A and Track B. Freeze contract changes after the split unless both tracks agree.

## 0:20–1:35 — Two tracks in parallel

- **Track A:** implement one-photo upload, the Nebius vision route, structured inventory parsing, and the mandatory numbered-card review. Build against the shared fixture first so UI work is never blocked by the model call.

- **Track B:** implement the Neo4j schema; ingest the Meguro source documents and chunks; extract and link the smallest useful set of rules; prove evidence retrieval with one test query; then add deterministic disposal/resale/giveaway heuristics and a simple moving-cost range. Limit the dataset to the furniture categories needed by the demo fixture.

## 1:35–2:20 — First integration

- Merge only after contract tests pass. Connect the reviewed inventory to the decision route and return one complete Meguro recommendation.

- If integration is not working by 2:00, stop all additional ward work and use the known fixture to finish the result flow while preserving a real Neo4j query in the path.

## 2:20–2:55 — Recommendation experience

- Show per-item disposal, resale, giveaway, and recycling options; the whole-inventory move estimate; the selected priority; the recommended complete or hybrid plan; assumptions; official Meguro instructions; and item-specific marketplace search links.

- Keep the calculation deterministic. Use the language model to identify and explain, not to invent fees or silently choose costs.

## 2:55–3:25 — Verification and demo hardening

- Test the shared schemas, one Neo4j rule lookup, priority scoring, and the happy-path route. Run lint, type checks, and the fastest relevant tests.

- Exercise the actual Nebius and Neo4j integrations once, then preserve a known-good photo and expected inventory as the demo case.

- Fix only demo-blocking defects. Add Shibuya or Minato sample data only if the full Meguro flow is already stable.

## 3:25–3:30 — Freeze

- Stop feature work, restart the app from a clean state, verify the two-minute demo path, and record any setup commands or credentials needed by the presenter.

## Demo acceptance criteria

- One uploaded photo produces a numbered, editable furniture inventory through Nebius.

- The user must review the inventory, provide origin, destination, deadline, access details, and priority, then request a recommendation.

- The demo visibly runs an idempotent Neo4j document-ingestion command, reports the documents and chunks added, then retrieves at least one Meguro disposal rule together with its supporting source excerpt, official URL, and verification date. This evidence must come from Neo4j rather than from UI constants.

- The result compares municipal disposal, selling or giving away, and moving; shows low, expected, and high estimates where appropriate; and explains the recommendation.

- A known fixture can carry the presentation if an external model call fails, while the real integrations remain implemented and independently demonstrable.

- The repository’s documented lint, type-check, and focused test commands pass.

# Deferred

- Multi-photo upload and cross-photo item deduplication follow the one-photo prototype unless the first demo requires them.

- Live mover quotes and provider integrations follow the transparent estimate if time permits. The MVP may prepare a quote-ready inventory without submitting it.

- External transaction preparation and submission, including municipal reservations, resale listings, quote requests, and payments, are deferred until after the recommendation MVP.

- Embedded live marketplace results are a stretch adapter behind the resale interface. The core recommendation must continue working when that adapter is absent or fails.
