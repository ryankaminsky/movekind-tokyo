import type {
  DecisionRequest,
  DetectedInventory,
  RecommendationResult,
} from "@/lib/contracts";

export const demoInventory = {
  schemaVersion: "1.0",
  imageId: "demo-living-room",
  model: "fixture",
  warnings: ["Dimensions are initial estimates and must be reviewed."],
  items: [
    {
      id: "item-sofa",
      name: "Two-seat sofa",
      category: "sofa",
      confidence: 0.94,
      dimensions: { widthCm: 160, depthCm: 82, heightCm: 78, assumed: true },
      condition: "good",
      notes: "Fabric sofa with removable cushions",
    },
    {
      id: "item-table",
      name: "Dining table",
      category: "table",
      confidence: 0.91,
      dimensions: { widthCm: 120, depthCm: 75, heightCm: 72, assumed: true },
      condition: "fair",
      notes: "Wood table; legs may be removable",
    },
  ],
} satisfies DetectedInventory;

export const demoDecisionRequest = {
  schemaVersion: "1.0",
  inventory: demoInventory,
  originWard: "meguro",
  destination: "Setagaya, Tokyo",
  moveOutDeadline: "2026-12-20",
  moveDate: "2026-12-18",
  originAccess: { floor: 3, hasElevator: true, carryDistanceMeters: 20 },
  destinationAccess: { floor: 2, hasElevator: false, carryDistanceMeters: 15 },
  priority: "balanced",
} satisfies DecisionRequest;

export const demoRecommendation = {
  schemaVersion: "1.0",
  itemRecommendations: demoInventory.items.map((item, index) => ({
    itemId: item.id,
    disposalCostJpy: index === 0 ? 2000 : 1200,
    resaleValue: { currency: "JPY", low: 0, expected: index === 0 ? 4500 : 2000, high: 8000 },
    sellLikelihood: index === 0 ? "medium" : "low",
    giveawayLikelihood: "medium",
    marketplaceSearchUrls: [
      `https://jp.mercari.com/search?keyword=${encodeURIComponent(item.name)}`,
    ],
    recommendedAction: index === 0 ? "sell" : "dispose",
    reasons: ["The action balances expected value, effort, and the move-out deadline."],
    evidence: [
      {
        documentId: "meguro-bulky-waste-procedure",
        documentTitle: "Meguro bulky-waste procedure",
        chunkId: `meguro-demo-${index + 1}`,
        excerpt: "Demo evidence returned from the Neo4j source-document graph.",
        sourceUrl: "https://www.city.meguro.tokyo.jp/recycle/kurashi/gomi/tetuzuki.html",
        verifiedAt: "2026-12-12",
      },
    ],
  })),
  moveEstimate: { currency: "JPY", low: 12000, expected: 18000, high: 28000 },
  plans: [
    {
      id: "balanced-hybrid",
      title: "Sell the sofa, dispose of the table",
      totalCost: { currency: "JPY", low: 0, expected: 0, high: 3200 },
      effortScore: 3,
      validBeforeDeadline: true,
      steps: ["List the sofa", "Reserve Meguro bulky-waste pickup for the table"],
      explanation: "This keeps expected cost low without relying on selling every item.",
    },
  ],
  recommendedPlanId: "balanced-hybrid",
  generatedAt: "2026-12-12T00:00:00.000Z",
} satisfies RecommendationResult;
