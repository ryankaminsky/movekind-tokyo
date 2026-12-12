/**
 * Ward data packages and graph evidence types.
 * Files in src/server/graph use relative `.ts` imports so `npm run neo4j:seed` can run them with plain Node.
 */

export type WardSlug = "meguro" | "shibuya" | "minato";

export type SourceDocumentMeta = {
  id: string;
  file: string;
  title: string;
  sourceType: "official_municipal_guidance" | "official_municipal_fee_notice";
  url: string;
  verifiedAt: string;
};

export type RuleKind =
  /** Collected as municipal bulky waste with a listed fee. */
  | "bulky_fee"
  /** Collected as bulky waste, but the fee is not on the published list and must be confirmed. */
  | "bulky_confirm_fee"
  /** Not collected by the ward; a separate legal route applies. */
  | "not_accepted";

export type SizeBand = {
  id: string;
  label: string;
  /** Inclusive lower bound on the item's width in cm. */
  minWidthCm: number;
  /** Exclusive upper bound on the item's width in cm. */
  maxWidthCm: number;
};

export type DisposalRuleDef = {
  id: string;
  category: string;
  kind: RuleKind;
  sizeBand: SizeBand;
  feeJpy: number | null;
  /** Short label for what the fee covers, e.g. "Sofa for two or more people". */
  feeLabel: string;
  bookingChannelId: string | null;
  instructions: string;
  /** Supporting evidence: the document and section heading the rule was extracted from. */
  documentId: string;
  section: string;
};

export type BookingChannel = {
  id: string;
  label: string;
  url: string;
  phone?: string;
};

export type WardPackage = {
  ward: { slug: WardSlug; name: string; nameJa: string };
  version: string;
  status: "loaded" | "not_loaded";
  /** Days the ward says collection can take after booking. */
  collectionLeadDays: number;
  stickerDenominationsJpy: number[];
  documents: SourceDocumentMeta[];
  bookingChannels: BookingChannel[];
  rules: DisposalRuleDef[];
};

export type SourceChunk = {
  id: string;
  documentId: string;
  index: number;
  section: string;
  text: string;
};

export type LoadedDocument = SourceDocumentMeta & { contentHash: string; chunks: SourceChunk[] };

export type RuleLookupInput = {
  ward: WardSlug;
  /** Canonical category slug (see categories.ts). */
  category: string;
  widthCm: number;
};

/** What the decision engine gets back for one item. */
export type RuleEvidence = {
  ruleId: string;
  kind: RuleKind;
  category: string;
  sizeBandLabel: string;
  feeJpy: number | null;
  feeLabel: string;
  stickerCombination: string | null;
  instructions: string;
  booking: BookingChannel | null;
  evidence: {
    documentId: string;
    documentTitle: string;
    chunkId: string;
    section: string;
    excerpt: string;
    sourceUrl: string;
    verifiedAt: string;
  };
};

export type EvidenceSource = "neo4j" | "local-package";

export interface EvidenceProvider {
  /** "neo4j" when rules come from Aura; "local-package" is the labelled offline fallback. */
  readonly source: EvidenceSource;
  lookup(input: RuleLookupInput): Promise<RuleEvidence | null>;
  close?(): Promise<void>;
}

/** The only thing the graph layer needs from Neo4j: run Cypher, get plain objects back. */
export type CypherRunner = (query: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
