import { loadDocuments } from "./documents.ts";
import { neo4jEvidenceProvider, packageEvidenceProvider } from "./evidence.ts";
import { createDriver, driverRunner, neo4jConfigFromEnv } from "./neo4j.ts";
import type { EvidenceProvider, LoadedDocument } from "./types.ts";
import { WARD_PACKAGES } from "./wards.ts";

let localDocs: Promise<Record<string, LoadedDocument[]>> | null = null;

async function localProvider(): Promise<EvidenceProvider> {
  localDocs ??= (async () => {
    const entries = await Promise.all(
      Object.values(WARD_PACKAGES)
        .filter((pkg) => pkg.status === "loaded")
        .map(async (pkg) => [pkg.ward.slug, await loadDocuments(pkg)] as const),
    );
    return Object.fromEntries(entries);
  })();
  return packageEvidenceProvider(WARD_PACKAGES, await localDocs);
}

export type ProviderResult = { provider: EvidenceProvider; notice?: string };

/**
 * Neo4j Aura when NEO4J_URI/NEO4J_PASSWORD are set and reachable; otherwise the local ward package,
 * with a notice the UI shows so the fallback is never mistaken for graph data.
 */
export async function getEvidenceProvider(): Promise<ProviderResult> {
  const config = neo4jConfigFromEnv();
  if (!config) {
    return {
      provider: await localProvider(),
      notice: "Neo4j isn't configured, so rules come from the local Meguro data package (same sources, not the graph).",
    };
  }
  const driver = createDriver(config);
  try {
    await driver.verifyConnectivity({ database: config.database });
    return { provider: neo4jEvidenceProvider(driverRunner(driver, config.database), () => driver.close()) };
  } catch (error) {
    await driver.close().catch(() => {});
    console.error("[graph] Neo4j unreachable, using local package:", error instanceof Error ? error.message : error);
    return {
      provider: await localProvider(),
      notice: "Neo4j couldn't be reached, so rules come from the local Meguro data package (same sources, not the graph).",
    };
  }
}
