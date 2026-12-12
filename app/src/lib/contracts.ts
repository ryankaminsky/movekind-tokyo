import { z } from "zod";

export const dimensionsSchema = z.object({
  widthCm: z.number().positive(),
  depthCm: z.number().positive(),
  heightCm: z.number().positive(),
  assumed: z.boolean().default(true),
});

export const inventoryItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  confidence: z.number().min(0).max(1),
  dimensions: dimensionsSchema,
  condition: z.enum(["excellent", "good", "fair", "poor", "unknown"]),
  brand: z.string().optional(),
  notes: z.string().optional(),
});

export const detectedInventorySchema = z.object({
  schemaVersion: z.literal("1.0"),
  imageId: z.string().min(1),
  items: z.array(inventoryItemSchema).min(1),
  model: z.string().min(1),
  warnings: z.array(z.string()).default([]),
});

export const accessDetailsSchema = z.object({
  floor: z.number().int().min(0).default(0),
  hasElevator: z.boolean().default(false),
  carryDistanceMeters: z.number().min(0).default(10),
});

export const decisionRequestSchema = z.object({
  schemaVersion: z.literal("1.0"),
  inventory: detectedInventorySchema,
  originWard: z.enum(["meguro", "shibuya", "minato"]),
  destination: z.string().min(1),
  moveOutDeadline: z.string().date(),
  moveDate: z.string().date().optional(),
  originAccess: accessDetailsSchema,
  destinationAccess: accessDetailsSchema,
  priority: z.enum(["save_money", "minimize_effort", "balanced"]),
});

export const moneyRangeSchema = z.object({
  currency: z.literal("JPY"),
  low: z.number().min(0),
  expected: z.number().min(0),
  high: z.number().min(0),
});

export const evidenceSchema = z.object({
  documentId: z.string().min(1),
  documentTitle: z.string().min(1),
  chunkId: z.string().min(1),
  excerpt: z.string().min(1),
  sourceUrl: z.string().url(),
  verifiedAt: z.string().date(),
});

export const itemRecommendationSchema = z.object({
  itemId: z.string().min(1),
  disposalCostJpy: z.number().min(0).nullable(),
  resaleValue: moneyRangeSchema,
  sellLikelihood: z.enum(["low", "medium", "high"]),
  giveawayLikelihood: z.enum(["low", "medium", "high"]),
  marketplaceSearchUrls: z.array(z.string().url()),
  recommendedAction: z.enum(["move", "dispose", "sell", "give_away", "recycle"]),
  reasons: z.array(z.string()).min(1),
  evidence: z.array(evidenceSchema),
});

export const recommendationPlanSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  totalCost: moneyRangeSchema,
  effortScore: z.number().min(1).max(5),
  validBeforeDeadline: z.boolean(),
  steps: z.array(z.string()).min(1),
  explanation: z.string().min(1),
});

export const recommendationResultSchema = z.object({
  schemaVersion: z.literal("1.0"),
  itemRecommendations: z.array(itemRecommendationSchema).min(1),
  moveEstimate: moneyRangeSchema,
  plans: z.array(recommendationPlanSchema).min(1),
  recommendedPlanId: z.string().min(1),
  generatedAt: z.string().datetime(),
});

export type DetectedInventory = z.infer<typeof detectedInventorySchema>;
export type DecisionRequest = z.infer<typeof decisionRequestSchema>;
export type RecommendationResult = z.infer<typeof recommendationResultSchema>;
