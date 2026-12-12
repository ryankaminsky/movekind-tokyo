/**
 * Copy-ready Cypher for Neo4j Browser / Aura: shows the same provenance the app used.
 * Values are inlined (no parameters) so the query runs as pasted.
 */

function literal(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** One item's rule with its ward, category, size band, fee, booking route and supporting source row. */
export function itemProvenanceCypher(ward: string, ruleId: string): string {
  return [
    `MATCH p1 = (:Ward {slug: ${literal(ward)}})-[:HAS_DISPOSAL_RULE]->(r:DisposalRule {id: ${literal(ruleId)}})-[:APPLIES_TO]->(:ItemCategory)`,
    `MATCH p2 = (:SourceDocument)-[:HAS_CHUNK]->(:SourceChunk)-[:SUPPORTS]->(r)`,
    `OPTIONAL MATCH p3 = (r)-[:USES_SIZE_BAND]->(:SizeBand)`,
    `OPTIONAL MATCH p4 = (r)-[:HAS_FEE]->(:FeeRule)`,
    `OPTIONAL MATCH p5 = (r)-[:BOOKED_VIA]->(:BookingChannel)`,
    `RETURN p1, p2, p3, p4, p5`,
  ].join("\n");
}

/** Every rule used by a plan, so the whole recommendation can be viewed as one graph. */
export function planProvenanceCypher(ward: string, ruleIds: string[]): string {
  const ids = [...new Set(ruleIds)].map(literal).join(", ");
  return [
    `MATCH p1 = (:Ward {slug: ${literal(ward)}})-[:HAS_DISPOSAL_RULE]->(r:DisposalRule)-[:APPLIES_TO]->(:ItemCategory)`,
    `WHERE r.id IN [${ids}]`,
    `MATCH p2 = (:SourceDocument)-[:HAS_CHUNK]->(:SourceChunk)-[:SUPPORTS]->(r)`,
    `OPTIONAL MATCH p3 = (r)-[:USES_SIZE_BAND]->(:SizeBand)`,
    `OPTIONAL MATCH p4 = (r)-[:HAS_FEE]->(:FeeRule)`,
    `RETURN p1, p2, p3, p4`,
  ].join("\n");
}
