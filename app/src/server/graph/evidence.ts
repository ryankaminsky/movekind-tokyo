import { measurements } from "./measures.ts";
import type {
  CypherRunner,
  EvidenceProvider,
  LoadedDocument,
  Measure,
  RuleEvidence,
  RuleKind,
  RuleLookupInput,
  WardPackage,
} from "./types.ts";

/**
 * Deterministic graph traversal: Ward → DisposalRule → (ItemCategory, SizeBand) and back to the
 * SourceChunk/SourceDocument that SUPPORTS the rule. Each band says which measurement it uses
 * (width, longest side, sum of the two longest sides…), mirroring how the ward words its bands.
 */
export const RULE_LOOKUP_QUERY = `
MATCH (:Ward {slug: $ward})-[:HAS_DISPOSAL_RULE]->(r:DisposalRule)-[:APPLIES_TO]->(:ItemCategory {slug: $category})
MATCH (r)-[:USES_SIZE_BAND]->(band:SizeBand)
WITH r, band, $m[band.measure] AS measured
WHERE band.minCm < measured AND measured <= band.maxCm
MATCH (d:SourceDocument)-[:HAS_CHUNK]->(chunk:SourceChunk)-[:SUPPORTS]->(r)
OPTIONAL MATCH (r)-[:HAS_FEE]->(fee:FeeRule)
OPTIONAL MATCH (r)-[:BOOKED_VIA]->(booking:BookingChannel)
RETURN r.id AS ruleId, r.kind AS kind, r.instructions AS instructions, r.feeLabel AS feeLabel,
       band.label AS sizeBandLabel, band.measure AS measure, measured,
       fee.amountJpy AS feeJpy, fee.stickerCombination AS stickers,
       booking.id AS bookingId, booking.label AS bookingLabel, booking.url AS bookingUrl, booking.phone AS bookingPhone,
       d.id AS documentId, d.title AS documentTitle, d.url AS sourceUrl, d.verifiedAt AS verifiedAt,
       chunk.id AS chunkId, chunk.section AS section, chunk.text AS excerpt
ORDER BY band.minCm DESC
LIMIT 1`;

function str(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function numOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function evidenceFromRow(row: Record<string, unknown>, category: string): RuleEvidence {
  const measure = (str(row.measure) || "any") as Measure;
  return {
    ruleId: str(row.ruleId),
    kind: str(row.kind) as RuleKind,
    category,
    sizeBandLabel: str(row.sizeBandLabel),
    measure,
    measuredCm: measure === "any" ? null : numOrNull(row.measured),
    feeJpy: numOrNull(row.feeJpy),
    feeLabel: str(row.feeLabel),
    stickerCombination: row.stickers ? str(row.stickers) : null,
    instructions: str(row.instructions),
    booking: row.bookingId
      ? {
          id: str(row.bookingId),
          label: str(row.bookingLabel),
          url: str(row.bookingUrl),
          ...(row.bookingPhone ? { phone: str(row.bookingPhone) } : {}),
        }
      : null,
    evidence: {
      documentId: str(row.documentId),
      documentTitle: str(row.documentTitle),
      chunkId: str(row.chunkId),
      section: str(row.section),
      excerpt: str(row.excerpt),
      sourceUrl: str(row.sourceUrl),
      verifiedAt: str(row.verifiedAt).slice(0, 10),
    },
  };
}

export function neo4jEvidenceProvider(run: CypherRunner, close?: () => Promise<void>): EvidenceProvider {
  return {
    source: "neo4j",
    async lookup({ ward, category, dimensions }: RuleLookupInput) {
      const rows = await run(RULE_LOOKUP_QUERY, { ward, category, m: measurements(dimensions) });
      return rows[0] ? evidenceFromRow(rows[0], category) : null;
    },
    close,
  };
}

/**
 * Offline fallback: the same ward package and source documents, matched in memory.
 * Results are labelled "local-package" so the UI never presents them as coming from Neo4j.
 */
export function packageEvidenceProvider(
  packages: Record<string, WardPackage>,
  docsByWard: Record<string, LoadedDocument[]>,
): EvidenceProvider {
  return {
    source: "local-package",
    async lookup({ ward, category, dimensions }: RuleLookupInput) {
      const pkg = packages[ward];
      const docs = docsByWard[ward] ?? [];
      if (!pkg || pkg.status !== "loaded") return null;
      const m = measurements(dimensions);
      const rule = pkg.rules
        .filter((r) => r.category === category)
        .filter((r) => r.sizeBand.minCm < m[r.sizeBand.measure] && m[r.sizeBand.measure] <= r.sizeBand.maxCm)
        .sort((a, b) => b.sizeBand.minCm - a.sizeBand.minCm)[0];
      if (!rule) return null;
      const doc = docs.find((d) => d.id === rule.documentId);
      const chunk = doc?.chunks.find((c) => c.section === rule.section);
      if (!doc || !chunk) return null;
      const booking = pkg.bookingChannels.find((b) => b.id === rule.bookingChannelId) ?? null;
      return evidenceFromRow(
        {
          ruleId: rule.id,
          kind: rule.kind,
          instructions: rule.instructions,
          feeLabel: rule.feeLabel,
          sizeBandLabel: rule.sizeBand.label,
          measure: rule.sizeBand.measure,
          measured: m[rule.sizeBand.measure],
          feeJpy: rule.feeJpy,
          stickers: rule.stickers,
          bookingId: booking?.id,
          bookingLabel: booking?.label,
          bookingUrl: booking?.url,
          bookingPhone: booking?.phone,
          documentId: doc.id,
          documentTitle: doc.title,
          sourceUrl: doc.url,
          verifiedAt: doc.verifiedAt,
          chunkId: chunk.id,
          section: chunk.section,
          excerpt: chunk.text,
        },
        category,
      );
    },
  };
}
