import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { LoadedDocument, SourceChunk, SourceDocumentMeta, WardPackage } from "./types.ts";
import type { ItemListSnapshot } from "./wards.ts";

/** One chunk per `## ` section; ids are stable (`<documentId>:<n>`) so re-seeding merges in place. */
export function splitMarkdown(documentId: string, markdown: string): SourceChunk[] {
  const chunks = markdown
    .split(/^## /m)
    .slice(1)
    .map((section, index) => {
      const [heading, ...body] = section.trim().split("\n");
      return {
        id: `${documentId}:${index + 1}`,
        documentId,
        index,
        section: heading.trim(),
        text: body.join("\n").trim(),
      };
    });
  if (chunks.length === 0) throw new Error(`No "## " sections found in ${documentId}`);
  return chunks;
}

/** One chunk per listed item; the section is the official item name so rules can cite the exact row. */
export function splitItemList(documentId: string, snapshot: ItemListSnapshot): SourceChunk[] {
  return snapshot.items.map((r, index) => ({
    id: `${documentId}:${index + 1}`,
    documentId,
    index,
    section: r.item,
    text: `${r.category} › ${r.item}: ¥${r.feeJpy.toLocaleString("en-US")} per item (A sticker × ${r.ticketA}, B sticker × ${r.ticketB})`,
  }));
}

export function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function dataDir(appRoot = process.cwd()): string {
  return path.join(appRoot, "data", "neo4j");
}

export async function loadDocument(doc: SourceDocumentMeta, dir = dataDir()): Promise<LoadedDocument> {
  const raw = await readFile(path.join(dir, doc.file), "utf8");
  const chunks = doc.format === "item-list-json" ? splitItemList(doc.id, JSON.parse(raw)) : splitMarkdown(doc.id, raw);
  return { ...doc, contentHash: contentHash(raw), chunks };
}

export async function loadDocuments(pkg: WardPackage, dir = dataDir()): Promise<LoadedDocument[]> {
  return Promise.all(pkg.documents.map((doc) => loadDocument(doc, dir)));
}

/** Every rule must point at a real chunk, otherwise provenance would be broken. */
export function validatePackage(pkg: WardPackage, docs: LoadedDocument[]): string[] {
  const problems: string[] = [];
  for (const rule of pkg.rules) {
    const doc = docs.find((d) => d.id === rule.documentId);
    if (!doc) problems.push(`${rule.id}: unknown document ${rule.documentId}`);
    else if (!doc.chunks.some((c) => c.section === rule.section))
      problems.push(`${rule.id}: no section "${rule.section}" in ${rule.documentId}`);
    if (rule.bookingChannelId && !pkg.bookingChannels.some((b) => b.id === rule.bookingChannelId))
      problems.push(`${rule.id}: unknown booking channel ${rule.bookingChannelId}`);
  }
  const ids = new Set<string>();
  for (const rule of pkg.rules) {
    if (ids.has(rule.id)) problems.push(`${rule.id}: duplicate rule id`);
    ids.add(rule.id);
  }
  return problems;
}
