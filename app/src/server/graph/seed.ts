import { CATEGORIES } from "./categories.ts";
import { stickerCombination } from "./stickers.ts";
import type { CypherRunner, LoadedDocument, WardPackage } from "./types.ts";

export const CONSTRAINTS = [
  "CREATE CONSTRAINT ward_slug IF NOT EXISTS FOR (n:Ward) REQUIRE n.slug IS UNIQUE",
  "CREATE CONSTRAINT source_document_id IF NOT EXISTS FOR (n:SourceDocument) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT source_chunk_id IF NOT EXISTS FOR (n:SourceChunk) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT item_category_slug IF NOT EXISTS FOR (n:ItemCategory) REQUIRE n.slug IS UNIQUE",
  "CREATE CONSTRAINT size_band_id IF NOT EXISTS FOR (n:SizeBand) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT disposal_rule_id IF NOT EXISTS FOR (n:DisposalRule) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT fee_rule_id IF NOT EXISTS FOR (n:FeeRule) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT booking_channel_id IF NOT EXISTS FOR (n:BookingChannel) REQUIRE n.id IS UNIQUE",
];

export type SeedSummary = {
  ward: string;
  documents: { added: number; updated: number; unchanged: number };
  chunks: number;
  rules: number;
  supportLinks: number;
};

/**
 * Idempotent: everything is MERGEd on stable ids, stale chunks/rules for this ward are removed,
 * and rule provenance links are rebuilt, so re-running updates in place without duplicates.
 */
export async function seedWard(run: CypherRunner, pkg: WardPackage, docs: LoadedDocument[]): Promise<SeedSummary> {
  for (const query of CONSTRAINTS) await run(query);

  await run(
    `MERGE (w:Ward {slug: $slug}) SET w.name = $name, w.nameJa = $nameJa, w.packageVersion = $version,
       w.collectionLeadDays = $leadDays`,
    { ...pkg.ward, version: pkg.version, leadDays: pkg.collectionLeadDays },
  );

  const documents = { added: 0, updated: 0, unchanged: 0 };
  for (const doc of docs) {
    const [existing] = await run(`OPTIONAL MATCH (d:SourceDocument {id: $id}) RETURN d.contentHash AS hash`, {
      id: doc.id,
    });
    const previous = existing?.hash ?? null;
    if (previous === null) documents.added += 1;
    else if (previous !== doc.contentHash) documents.updated += 1;
    else documents.unchanged += 1;

    const chunkIds = doc.chunks.map((c) => c.id);
    await run(
      `MATCH (w:Ward {slug: $ward})
       MERGE (d:SourceDocument {id: $id})
       SET d.title = $title, d.sourceType = $sourceType, d.url = $url, d.ward = $ward,
           d.verifiedAt = $verifiedAt, d.contentHash = $contentHash
       MERGE (w)-[:PUBLISHES]->(d)
       WITH d
       OPTIONAL MATCH (d)-[:HAS_CHUNK]->(stale:SourceChunk) WHERE NOT stale.id IN $chunkIds
       DETACH DELETE stale`,
      {
        ward: pkg.ward.slug,
        id: doc.id,
        title: doc.title,
        sourceType: doc.sourceType,
        url: doc.url,
        verifiedAt: doc.verifiedAt,
        contentHash: doc.contentHash,
        chunkIds,
      },
    );
    await run(
      `MATCH (d:SourceDocument {id: $documentId})
       UNWIND $chunks AS chunk
       MERGE (c:SourceChunk {id: chunk.id})
       SET c.index = chunk.index, c.section = chunk.section, c.text = chunk.text, c.documentId = $documentId
       MERGE (d)-[:HAS_CHUNK]->(c)
       WITH c ORDER BY c.index
       WITH collect(c) AS ordered
       UNWIND range(0, size(ordered) - 2) AS i
       WITH ordered[i] AS first, ordered[i + 1] AS second
       MERGE (first)-[:NEXT_CHUNK]->(second)`,
      { documentId: doc.id, chunks: doc.chunks.map(({ id, index, section, text }) => ({ id, index, section, text })) },
    );
  }

  await run(
    `UNWIND $channels AS ch
     MERGE (b:BookingChannel {id: ch.id})
     SET b.label = ch.label, b.url = ch.url, b.phone = ch.phone`,
    { channels: pkg.bookingChannels.map((b) => ({ ...b, phone: b.phone ?? null })) },
  );

  await run(
    `UNWIND $categories AS cat
     MERGE (c:ItemCategory {slug: cat.slug}) SET c.name = cat.name, c.aliases = cat.aliases`,
    { categories: CATEGORIES },
  );

  const ruleIds = pkg.rules.map((r) => r.id);
  await run(
    `MATCH (:Ward {slug: $ward})-[:HAS_DISPOSAL_RULE]->(r:DisposalRule) WHERE NOT r.id IN $ruleIds
     OPTIONAL MATCH (r)-[:HAS_FEE]->(f:FeeRule)
     DETACH DELETE r, f`,
    { ward: pkg.ward.slug, ruleIds },
  );

  // Rebuild each rule's links so a changed section, band or fee never leaves stale provenance behind.
  await run(
    `MATCH (r:DisposalRule)-[rel:APPLIES_TO|USES_SIZE_BAND|BOOKED_VIA]->() WHERE r.id IN $ruleIds DELETE rel`,
    { ruleIds },
  );
  await run(`MATCH (r:DisposalRule)<-[s:SUPPORTS]-() WHERE r.id IN $ruleIds DELETE s`, { ruleIds });
  await run(`MATCH (r:DisposalRule)-[:HAS_FEE]->(f:FeeRule) WHERE r.id IN $ruleIds DETACH DELETE f`, { ruleIds });

  await run(
    `MATCH (w:Ward {slug: $ward})
     UNWIND $rules AS rule
     MATCH (category:ItemCategory {slug: rule.category})
     MATCH (:SourceDocument {id: rule.documentId})-[:HAS_CHUNK]->(chunk:SourceChunk {section: rule.section})
     MERGE (band:SizeBand {id: $ward + ':' + rule.category + ':' + rule.bandId})
     SET band.label = rule.bandLabel, band.minWidthCm = rule.minWidthCm, band.maxWidthCm = rule.maxWidthCm
     MERGE (r:DisposalRule {id: rule.id})
     SET r.ward = $ward, r.kind = rule.kind, r.instructions = rule.instructions, r.feeLabel = rule.feeLabel
     MERGE (w)-[:HAS_DISPOSAL_RULE]->(r)
     MERGE (r)-[:APPLIES_TO]->(category)
     MERGE (r)-[:USES_SIZE_BAND]->(band)
     MERGE (band)-[:FOR_CATEGORY]->(category)
     MERGE (chunk)-[:SUPPORTS]->(r)
     WITH r, rule
     OPTIONAL MATCH (booking:BookingChannel {id: rule.bookingChannelId})
     FOREACH (ignored IN CASE WHEN booking IS NULL THEN [] ELSE [1] END | MERGE (r)-[:BOOKED_VIA]->(booking))
     WITH r, rule
     FOREACH (ignored IN CASE WHEN rule.feeJpy IS NULL THEN [] ELSE [1] END |
       MERGE (f:FeeRule {id: rule.id + ':fee'})
       SET f.amountJpy = rule.feeJpy, f.currency = 'JPY', f.stickerCombination = rule.stickers
       MERGE (r)-[:HAS_FEE]->(f))`,
    {
      ward: pkg.ward.slug,
      rules: pkg.rules.map((r) => ({
        id: r.id,
        category: r.category,
        kind: r.kind,
        instructions: r.instructions,
        feeLabel: r.feeLabel,
        feeJpy: r.feeJpy,
        stickers: r.feeJpy === null ? null : stickerCombination(r.feeJpy, pkg.stickerDenominationsJpy),
        bookingChannelId: r.bookingChannelId,
        documentId: r.documentId,
        section: r.section,
        bandId: r.sizeBand.id,
        bandLabel: r.sizeBand.label,
        minWidthCm: r.sizeBand.minWidthCm,
        maxWidthCm: r.sizeBand.maxWidthCm,
      })),
    },
  );

  const [counts] = await run(
    `MATCH (w:Ward {slug: $ward})
     OPTIONAL MATCH (w)-[:PUBLISHES]->(:SourceDocument)-[:HAS_CHUNK]->(c:SourceChunk)
     WITH w, count(DISTINCT c) AS chunks
     OPTIONAL MATCH (w)-[:HAS_DISPOSAL_RULE]->(r:DisposalRule)
     WITH w, chunks, count(DISTINCT r) AS rules
     OPTIONAL MATCH (w)-[:HAS_DISPOSAL_RULE]->(:DisposalRule)<-[s:SUPPORTS]-(:SourceChunk)
     RETURN chunks, rules, count(s) AS supportLinks`,
    { ward: pkg.ward.slug },
  );

  return {
    ward: pkg.ward.slug,
    documents,
    chunks: Number(counts?.chunks ?? 0),
    rules: Number(counts?.rules ?? 0),
    supportLinks: Number(counts?.supportLinks ?? 0),
  };
}

export function formatSummary(s: SeedSummary): string {
  const d = s.documents;
  return `Neo4j seed (${s.ward}): documents ${d.added} added, ${d.updated} updated, ${d.unchanged} unchanged · ${s.chunks} chunks · ${s.rules} rules · ${s.supportLinks} provenance links`;
}
