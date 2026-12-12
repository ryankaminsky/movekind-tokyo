# MoveKind Tokyo — app

This folder is the Next.js application. See the [project README](../README.md) for what it does, setup, environment variables, the Neo4j seed, the demo script and limitations.

Quick start:

```bash
npm ci
cp .env.example .env.local   # add Nebius and Neo4j values
npm run neo4j:seed
npm run dev
```

Checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
