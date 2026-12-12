# MoveKind Tokyo

**Snap a photo of your room, and get a move-out plan for Tokyo:** what to move, sell, give away, put out for ward bulky-waste pickup, or send to appliance recycling — with official fees, sticker counts, deadlines and links, and the source of every rule shown on screen.

Built for a 3.5-hour hackathon. **Meguro** and **Shibuya** are loaded end to end; Minato shares the schema and is next.

---

## What it does

1. **Upload a photo** (or press **Try the demo room**). A Nebius Token Factory vision model lists each piece of furniture with a category, estimated size, condition, handling note and a bounding box. The browser crops a thumbnail for each item.
2. **Review the inventory.** Every item is a numbered, editable card: fix names, categories, sizes and condition, add or remove items. Sizes from a photo are marked *assumed* until you edit them.
3. **Describe the move.** Origin ward, destination (any of Tokyo's 23 wards), move-out deadline, floor / elevator / carry distance at both ends, and your priority: *save money*, *balanced* or *minimize effort*.
4. **Get a plan.** For each item the app looks up the ward rule in **Neo4j**, estimates resale and giveaway chances, and prices the move. It compares complete and hybrid plans, excludes plans that miss the deadline, and recommends one for your priority:
   - plan cards with **Costs**, **Sale proceeds** and **Net proceeds / Net cost** — click any plan to see what it means for each item;
   - a dated checklist (list items today, book pickup, buy *N* × A + *M* × B stickers, put out by 8:00 on pickup day);
   - an item table with the action, pickup/recycling cost with sticker badges, sale range, and the next step (Mercari / Jimoty, Meguro booking, appliance-recycling guide, or the scan's handling note when moving);
   - **Why?** on any row: the reasoning, an option comparison, the official source row, and a diagram of the graph path the lookup walked;
   - a **Graph activity** panel showing every Neo4j lookup for the request with its measured time, plus copy-ready Cypher to show the same paths in Neo4j Browser.

Nothing is booked, listed or paid on the user's behalf.

---

## Screenshots

**1 · Photo → editable inventory.** Nebius lists each item with a cropped thumbnail, category, condition, handling note and *assumed* sizes to confirm.

![Photo upload and inventory review](docs/screenshots/1-review.jpg)

**2 · Move details.** Origin ward, destination, deadline, access at both ends and priority become a validated `DecisionRequest`.

![Move details form](docs/screenshots/2-move-details.jpg)

**3 · Plans compared.** Costs, sale proceeds and the net for each plan; the recommended plan's dated checklist with sticker counts. Click any plan to switch the item view.

![Plan comparison and recommended plan](docs/screenshots/3-plans.jpg)

**4 · What to do with each item.** Action, ward pickup cost with A/B sticker badges, sale range and the next step (Mercari / Jimoty or the ward booking).

![Item table](docs/screenshots/4-items.jpg)

**5 · Why? — evidence from Neo4j.** The official row, instructions, option comparison and the graph path the lookup walked, with copy-ready Cypher for Neo4j Browser.

![Why panel with Neo4j graph path](docs/screenshots/5-why-graph-path.jpg)

**6 · Graph activity.** Every rule lookup for the request with its measured time, path and cited source row.

![Graph activity panel](docs/screenshots/6-graph-activity.jpg)

---

## How it works

```
 Browser (Next.js app)                         Server (Next.js route handlers)                 External
 ─────────────────────                         ──────────────────────────────                 ────────
 Upload photo ──(downscale)──► POST /api/analyze ──► Nebius Token Factory (OpenAI-compatible)
                                 strict JSON schema · thinking pass, fast fallback · boxes
 Review cards ◄── DetectedInventory (+ boxes) ◄──┘
 Crop thumbnails (canvas)
 Move details ──► DecisionRequest ──► POST /api/recommend
                                        ├─ resolveCategory(item)                 Neo4j Aura
                                        ├─ graph rule lookup per item ─────────► Ward → DisposalRule → ItemCategory / SizeBand
                                        │   (timed, with provenance)  ◄──────────   ← SourceChunk ← SourceDocument, FeeRule, BookingChannel
                                        ├─ resale / giveaway heuristics
                                        ├─ moving estimate (volume, distance, stairs, season)
                                        └─ plans → priority ranking → RecommendationResult (+ UI metadata)
 Plans, table, Why?, Graph activity ◄──┘
```

- **Shared contracts** (`app/src/lib/contracts.ts`, Zod): `DetectedInventory`, `DecisionRequest`, `RecommendationResult`. Both routes validate input and output against them. UI-only extras (notices, boxes, per-plan reasons, graph trace) travel alongside the contract, never inside it.
- **Nebius vision** (`app/src/lib/nebius.ts`, `vision.ts`): `deepseek-ai/DeepSeek-V4.1-Flash-1017-fast` with a strict JSON schema (length caps stop runaway output). A detailed "thinking" pass runs first with an 8k-token budget; if it is cut off or fails, a fast no-thinking pass answers. Replies are normalised into the contract (ids, clamped confidence, sizes marked assumed).
- **Neo4j graph** (`app/src/server/graph/`): ward data packages are seeded idempotently and queried by deterministic traversal — no embeddings. Fees are never typed by hand: every fee and ticket split is read from the ward's own published item list (Meguro: all 368 items; Shibuya: all 433), saved verbatim. Rows whose own numbers don't add up are flagged at seed time and never used.
- **Decision engine** (`app/src/server/decision/`): transparent heuristics with every assumption listed; deterministic, so the language model identifies items but never invents fees or chooses costs.

### Graph model

```
(:Ward)-[:PUBLISHES]->(:SourceDocument)-[:HAS_CHUNK]->(:SourceChunk)-[:NEXT_CHUNK]->(:SourceChunk)
(:Ward)-[:HAS_DISPOSAL_RULE]->(:DisposalRule)
(:SourceChunk)-[:SUPPORTS]->(:DisposalRule)
(:DisposalRule)-[:APPLIES_TO]->(:ItemCategory)
(:DisposalRule)-[:USES_SIZE_BAND]->(:SizeBand)-[:FOR_CATEGORY]->(:ItemCategory)
(:DisposalRule)-[:HAS_FEE]->(:FeeRule)
(:DisposalRule)-[:BOOKED_VIA]->(:BookingChannel)
```

Size bands carry the measurement the ward itself uses — width (sofas, beds, Shibuya TV stands), longest side (tables), sum of the two longest sides (Meguro storage), **width + height** (Shibuya storage), thickness (mattresses) — and the lookup picks the measured value per band. `ItemCategory` nodes are shared, so one category (e.g. *Sofa*) carries each ward's rules side by side.

| Ward | Documents | Chunks | Rules | Notes |
|---|---|---|---|---|
| Meguro | 4 | 381 | 51 | Reception 03-5715-0053; collection "about two weeks" after booking |
| Shibuya | 3 | 439 | 48 | Reception 03-6834-4777 (web / LINE / phone); 2 official rows flagged as inconsistent and skipped |
| Minato | — | — | — | Schema ready, not loaded |

Rules cover sofas, chairs, tables, desks, beds, mattresses, futons, clothes racks, storage families (shelves, bookshelves, TV stands, chests, racks), heaters, stoves, microwaves, kotatsu and more. TVs, refrigerators, washing machines and air conditioners route to Home Appliance Recycling; PCs to PC recycling.

Adding a ward = a data package in `app/src/server/graph/wards.ts` (documents, booking channels, category → official-row mappings and band thresholds) plus its source files in `app/data/neo4j/`; the lookup Cypher, engine and UI take the ward's name, phone and lead time from the package.

---

## Setup

**Requirements:** Node.js **22.18+** (the seed script runs TypeScript directly; tested on Node 25), npm, a Nebius Token Factory API key, and a Neo4j database (Aura Free works).

```bash
git clone https://github.com/ryankaminsky/movekind-tokyo.git
cd movekind-tokyo/app
npm ci
cp .env.example .env.local   # then fill in the values below
```

| Variable | Required | Example / default |
|---|---|---|
| `NEBIUS_API_KEY` | for live photo analysis | your Token Factory key |
| `NEBIUS_VISION_MODEL` | for live photo analysis | `deepseek-ai/DeepSeek-V4.1-Flash-1017-fast` |
| `NEBIUS_BASE_URL` | no | `https://api.tokenfactory.nebius.com/v1/` |
| `NEO4J_URI` | for graph lookups | `neo4j+s://<id>.databases.neo4j.io` |
| `NEO4J_USERNAME` | no | `neo4j` |
| `NEO4J_PASSWORD` | for graph lookups | your Aura password |
| `NEO4J_DATABASE` | no | `neo4j` |

Load the ward data into Neo4j, then run the app:

```bash
npm run neo4j:seed    # idempotent: first run adds, re-runs report "unchanged"
npm run dev           # http://localhost:3000
```

For the demo, use a production build (faster, no dev overlay):

```bash
npm run build && npm start
```

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server (Turbopack) |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Vitest suite (63 tests: contracts, vision parsing, inventory editing, graph seed/lookup via a mocked driver, decision engine, plans, routes) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run neo4j:seed` | Load every populated ward package into Neo4j; prints documents added/updated/unchanged, chunks, rules, provenance links |
| `npm run neo4j:check` | Validate the ward package offline (no database needed) |

Expected seed output:

```
Neo4j seed (meguro): documents 0 added, 0 updated, 4 unchanged · 381 chunks · 51 rules · 51 provenance links
Data check (shibuya): 2 listed rows flagged and not used:
  ⚠ 「鏡台（高さ40cm以上70cm未満） （注）いすは別受付」: ¥900 but tickets A×3 + B×0 = ¥600
  ⚠ 「タンス」: サイズE ¥400 is cheaper than サイズD ¥2300
Neo4j seed (shibuya): documents 0 added, 0 updated, 3 unchanged · 439 chunks · 48 rules · 48 provenance links
Skipping Minato: data package not loaded yet.
```

---

## Two-minute demo

1. **Graph first (15 s).** Run `npm run neo4j:seed` and point at "4 unchanged" — re-running never duplicates data.
2. **Photo (20 s).** Press **Try the demo room**. The tatami-room photo is analysed live by Nebius; five cards appear with cropped thumbnails, assumed sizes and the model's warnings.
3. **Review (15 s).** Edit a size — the *assumed* badge turns *confirmed*. **Confirm inventory**.
4. **Move details (15 s).** Destination *Setagaya*, a deadline two to three weeks out, priority *Balanced*. **Get my move-out plan**.
5. **Plan (30 s).** The recommended plan shows net proceeds, a dated checklist and sticker counts. Click **Move everything** and **Sell or give away first** to show how every item's action changes; click back.
6. **Neo4j (25 s).** Open **Graph activity** — one timed Cypher traversal per item. Click the wardrobe row: its **Why?** shows the official Meguro row (たんす・チェスト【大】 ¥1,300) and the graph path diagram. Optionally **Copy Cypher for Neo4j Browser** and run it in Aura to show the same path.

**If something fails mid-demo:**
- Nebius down or slow → the demo photo falls back to a **recorded** Nebius result for the same photo, labelled as such.
- Neo4j unreachable → rules come from the same Meguro package locally, with an amber "Neo4j not connected" badge everywhere.
- Both can be shown deliberately by removing the keys from `.env.local` and restarting.

---

## Data sources

All ward facts are snapshots of official pages, verified 2026-12-12, stored in `app/data/neo4j/` with their URLs:

| Document | Source |
|---|---|
| Meguro bulky-waste procedure | https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tetuzuki.html |
| Meguro bulky-waste fee notice | https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tesuryokaitei.html |
| Items not accepted as bulky waste | https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/konnanbutu.html |
| Meguro online reception item list (368 items) | https://www2.sodai-web.jp/sodai/itemSelect.na?id=10&ptype=4 |
| Shibuya bulky-waste procedure / items not accepted | https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/gomi_sodai.html |
| Shibuya item fee list (433 items; HTML version of `sibuyaku_Sodaitesuuryou202512.pdf`, page updated 2025-12-10) | https://www.city.shibuya.tokyo.jp/kurashi/gomi/kateigomi/sibuyaku_sodaitesuuryou.html |

Resale ranges, giveaway chances and moving costs are **estimates** from transparent heuristics (`app/src/server/decision/heuristics.ts`, `moving.ts`); the UI lists every assumption and links to live Mercari / Jimoty searches for checking.

---

## Limitations

- **Meguro** and **Shibuya** are loaded; Minato is schema-ready but empty.
- Shibuya doesn't publish a waiting time for collection, so the app assumes up to two weeks and says so.
- Two rows on Shibuya's own fee list are internally inconsistent (鏡台 40–70 cm, タンス size E); they are flagged and not used.
- One photo per analysis; no cross-photo de-duplication yet.
- Assumptions shown in the UI: sofas up to 100 cm wide count as one-seat (Shibuya: 100–180 cm as two-seat), beds up to 120 cm wide as single (Shibuya: 120–140 cm as semi-double); glass-top tables aren't detected, so non-glass table fees are used.
- A round kerosene heater labelled "heater" maps to the fan-heater row (¥800) rather than the stove row (¥400) unless its category is edited to "stove".
- Items not on the ward's online list show "phone to confirm" instead of a fee.
- Resale, giveaway and moving figures are heuristics, not quotes.
- Bounding boxes come from the vision model and can be loose (thumbnails only).

## Troubleshooting

- **`Duplicate identifier` errors from `.next/types/… 2.ts`** — iCloud (or Finder) duplicated generated files. Delete `app/.next` and rebuild.
- **Turbopack "Could not find the Next.js package"** — `node_modules` is a symlink outside the project (e.g. in a git worktree). Run `npm ci` in that checkout instead.
- **Seed says credentials are missing** — the script reads `app/.env.local` from the directory you run it in; run it from `app/`.

## Repository layout

```
app/
  data/neo4j/                 official-source snapshots (Markdown + the 368-item list as JSON)
  public/demo/apt/            demo photos (apt1 is the default demo room)
  scripts/neo4j-seed.mjs      npm run neo4j:seed / neo4j:check
  src/app/                    page + route handlers (/api/analyze, /api/recommend)
  src/components/             upload & review, move form, results, graph views
  src/lib/                    contracts, Nebius vision, request building, Cypher builders, helpers
  src/server/graph/           ward packages, seeding, rule lookup (Neo4j + labelled local fallback)
  src/server/decision/        heuristics, moving estimate, plans, recommendation
  src/fixtures/               shared demo fixture + recorded demo-photo analysis
  Move Out Assistant Plan.md  the hackathon plan this was built from
```

**Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, Zod 4, OpenAI JS SDK → Nebius Token Factory, neo4j-driver 6 → Neo4j Aura, Vitest.
