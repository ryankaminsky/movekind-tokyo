import neo4j, { type Driver } from "neo4j-driver";

import type { CypherRunner } from "./types.ts";

export type Neo4jConfig = { uri: string; username: string; password: string; database: string };

export function neo4jConfigFromEnv(env: NodeJS.ProcessEnv = process.env): Neo4jConfig | null {
  if (!env.NEO4J_URI || !env.NEO4J_PASSWORD) return null;
  return {
    uri: env.NEO4J_URI,
    username: env.NEO4J_USERNAME || "neo4j",
    password: env.NEO4J_PASSWORD,
    database: env.NEO4J_DATABASE || "neo4j",
  };
}

export function createDriver(config: Neo4jConfig): Driver {
  return neo4j.driver(config.uri, neo4j.auth.basic(config.username, config.password), {
    disableLosslessIntegers: true,
    connectionTimeout: 8_000,
  });
}

/** Wrap a driver as a CypherRunner that returns plain objects (numbers, strings, arrays). */
export function driverRunner(driver: Driver, database: string): CypherRunner {
  return async (query, params = {}) => {
    const result = await driver.executeQuery(query, params, { database });
    return result.records.map((record) => record.toObject());
  };
}
