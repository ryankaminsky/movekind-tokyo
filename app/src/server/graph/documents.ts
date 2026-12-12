import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { LoadedDocument, SourceChunk, WardPackage } from "./types.ts";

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

export function contentHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function dataDir(appRoot = process.cwd()): string {
  return path.join(appRoot, "data", "neo4j");
}

export async function loadDocuments(pkg: WardPackage, dir = dataDir()): Promise<LoadedDocument[]> {
  return Promise.all(
    pkg.documents.map(async (doc) => {
      const markdown = await readFile(path.join(dir, doc.file), "utf8");
      return { ...doc, contentHash: contentHash(markdown), chunks: splitMarkdown(doc.id, markdown) };
    }),
  );
}

/** Every rule must point at a real section, otherwise provenance would be broken. */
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
  return problems;
}
