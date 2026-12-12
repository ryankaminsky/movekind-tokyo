/**
 * Ward data packages and graph evidence types.
 * Files in src/server/graph use relative `.ts` imports so `npm run neo4j:seed` can run them with plain Node.
 */

export type WardSlug = "meguro" | "shibuya" | "minato";

export type SourceDocumentMeta = {
  id: string;
  file: string;
  /** markdown: one chunk per `## ` section. item-list-json: one chunk per listed item. */
  format: "markdown" | "item-list-json";
  title: string;
  sourceType: "official_municipal_guidance" | "official_municipal_fee_notice" | "official_reception_item_list";
  url: string;
  verifiedAt: string;
};

export type RuleKind =
  /** Collected as municipal bulky waste with a listed fee. */
  | "bulky_fee"
  /** Not collected by the ward; a separate legal route applies. */
  | "not_accepted";

/** Which measurement a size band is defined on, matching how the ward words its bands. */
export type Measure = "any" | "width" | "height" | "longestSide" | "twoLongestSum" | "widthPlusHeight";

export type SizeBand = {
  id: string;
  label: string;
  measure: Measure;
  /** Exclusive lower bound in cm ("over X cm"). */
  minCm: number;
  /** Inclusive upper bound in cm ("X cm or less"). */
  maxCm: number;
};

export type DisposalRuleDef = {
  id: string;
  category: string;
  kind: RuleKind;
  sizeBand: SizeBand;
  feeJpy: number | null;
  /** Sticker split as the ward lists it, e.g. "2 × A (¥200) + 3 × B (¥300)". */
  stickers: string | null;
  feeLabel: string;
  bookingChannelId: string | null;
  instructions: string;
  /** Supporting evidence: the document and chunk section (heading, or listed item name) it came from. */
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
  /** Days collection can take after booking (stated by the ward, or an assumption — see leadDaysStated). */
  collectionLeadDays: number;
  leadDaysStated: boolean;
  /** Main reception for bulky-waste bookings (also a BookingChannel). */
  reception: { label: string; phone: string; hours: string; url: string };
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

export type Dimensions = { widthCm: number; depthCm: number; heightCm: number };

export type RuleLookupInput = {
  ward: WardSlug;
  /** Canonical category slug (see categories.ts). */
  category: string;
  dimensions: Dimensions;
};

/** What the decision engine gets back for one item. */
export type RuleEvidence = {
  ruleId: string;
  kind: RuleKind;
  category: string;
  sizeBandLabel: string;
  /** The measured value the band was chosen on, e.g. 152 for "two longest sides = 152 cm". */
  measuredCm: number | null;
  measure: Measure;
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
