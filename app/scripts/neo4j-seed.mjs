// npm run neo4j:seed — idempotently loads every populated ward package into Neo4j.
// Plain Node (v23.6+) runs the TypeScript graph modules directly; no build step or extra tooling.
import { existsSync } from "node:fs";

import { loadDocuments, validatePackage } from "../src/server/graph/documents.ts";
import { createDriver, driverRunner, neo4jConfigFromEnv } from "../src/server/graph/neo4j.ts";
import { formatSummary, seedWard } from "../src/server/graph/seed.ts";
import { WARD_PACKAGES } from "../src/server/graph/wards.ts";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

async function checkPackages() {
  for (const pkg of Object.values(WARD_PACKAGES)) {
    if (pkg.status !== "loaded") continue;
    const docs = await loadDocuments(pkg);
    const problems = validatePackage(pkg, docs);
    if (problems.length) throw new Error(`Invalid ${pkg.ward.name} package:\n  ${problems.join("\n  ")}`);
    const chunks = docs.reduce((n, d) => n + d.chunks.length, 0);
    console.log(
      `Package check (${pkg.ward.slug} v${pkg.version}): ${docs.length} documents, ${chunks} chunks, ${pkg.rules.length} rules — valid. Nothing written to Neo4j.`,
    );
  }
}

async function main() {
  if (process.argv.includes("--check")) return checkPackages();
  const config = neo4jConfigFromEnv();
  if (!config) {
    console.error(
      "Neo4j credentials missing: set NEO4J_URI and NEO4J_PASSWORD (and optionally NEO4J_USERNAME, NEO4J_DATABASE) in app/.env.local.",
    );
    process.exitCode = 1;
    return;
  }

  const driver = createDriver(config);
  try {
    await driver.verifyConnectivity({ database: config.database });
    const run = driverRunner(driver, config.database);
    for (const pkg of Object.values(WARD_PACKAGES)) {
      if (pkg.status !== "loaded") {
        console.log(`Skipping ${pkg.ward.name}: data package not loaded yet.`);
        continue;
      }
      const docs = await loadDocuments(pkg);
      const problems = validatePackage(pkg, docs);
      if (problems.length) throw new Error(`Invalid ${pkg.ward.name} package:\n  ${problems.join("\n  ")}`);
      console.log(formatSummary(await seedWard(run, pkg, docs)));
    }
  } finally {
    await driver.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
