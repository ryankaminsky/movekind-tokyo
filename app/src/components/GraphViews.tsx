"use client";

import { useState } from "react";

/* ---------- copy Cypher ---------- */

export function CopyCypherButton({ cypher, label = "Copy Cypher" }: { cypher: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(cypher);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          window.prompt("Copy this Cypher into Neo4j Browser:", cypher);
        }
      }}
      title={cypher}
      className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
    >
      {copied ? "Copied ✓" : `${label} ⧉`}
    </button>
  );
}

/* ---------- provenance path diagram ---------- */

type NodeKind =
  | "Ward"
  | "DisposalRule"
  | "ItemCategory"
  | "SizeBand"
  | "FeeRule"
  | "BookingChannel"
  | "SourceChunk"
  | "SourceDocument";

/** Colours loosely follow Neo4j Browser's label palette so it reads as a graph. */
const NODE_COLORS: Record<NodeKind, { fill: string; stroke: string; text: string }> = {
  Ward: { fill: "#ccfbf1", stroke: "#0f766e", text: "#134e4a" },
  DisposalRule: { fill: "#fef3c7", stroke: "#d97706", text: "#78350f" },
  ItemCategory: { fill: "#ede9fe", stroke: "#7c3aed", text: "#4c1d95" },
  SizeBand: { fill: "#e0f2fe", stroke: "#0284c7", text: "#0c4a6e" },
  FeeRule: { fill: "#dcfce7", stroke: "#16a34a", text: "#14532d" },
  BookingChannel: { fill: "#ffe4e6", stroke: "#e11d48", text: "#881337" },
  SourceChunk: { fill: "#f5f5f4", stroke: "#78716c", text: "#292524" },
  SourceDocument: { fill: "#e2e8f0", stroke: "#475569", text: "#0f172a" },
};

type GraphNode = { id: string; kind: NodeKind; value: string; col: number; row: number };
type GraphEdge = { from: string; to: string; label: string };

export type ProvenanceInput = {
  ward: string;
  ruleId: string;
  categoryName: string | null;
  sizeBandLabel: string;
  measured: string | null;
  fee: string | null;
  bookingLabel: string | null;
  chunkLabel: string;
  documentTitle: string;
};

const W = 196;
const H = 52;
const COL_X = [8, 326, 644];
const ROW_Y = [8, 118, 228];

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * The path the rule lookup walked for one item, drawn from the values the query returned:
 * SourceDocument → SourceChunk → SUPPORTS → DisposalRule, plus its ward, category, size band, fee and booking route.
 */
export function ProvenanceGraph({ input, source }: { input: ProvenanceInput; source: "neo4j" | "local-package" }) {
  const nodes: GraphNode[] = [
    { id: "doc", kind: "SourceDocument", value: input.documentTitle, col: 0, row: 0 },
    { id: "chunk", kind: "SourceChunk", value: input.chunkLabel, col: 1, row: 0 },
    { id: "ward", kind: "Ward", value: input.ward, col: 0, row: 1 },
    { id: "rule", kind: "DisposalRule", value: input.ruleId, col: 1, row: 1 },
    { id: "cat", kind: "ItemCategory", value: input.categoryName ?? "—", col: 2, row: 1 },
    { id: "band", kind: "SizeBand", value: input.measured ? `${input.sizeBandLabel} (${input.measured})` : input.sizeBandLabel, col: 2, row: 2 },
    ...(input.fee ? [{ id: "fee", kind: "FeeRule" as const, value: input.fee, col: 1, row: 2 }] : []),
    ...(input.bookingLabel ? [{ id: "book", kind: "BookingChannel" as const, value: input.bookingLabel, col: 0, row: 2 }] : []),
  ];
  const edges: GraphEdge[] = [
    { from: "doc", to: "chunk", label: "HAS_CHUNK" },
    { from: "chunk", to: "rule", label: "SUPPORTS" },
    { from: "ward", to: "rule", label: "HAS_DISPOSAL_RULE" },
    { from: "rule", to: "cat", label: "APPLIES_TO" },
    { from: "rule", to: "band", label: "USES_SIZE_BAND" },
    ...(input.fee ? [{ from: "rule", to: "fee", label: "HAS_FEE" }] : []),
    ...(input.bookingLabel ? [{ from: "rule", to: "book", label: "BOOKED_VIA" }] : []),
  ];
  const pos = (id: string) => {
    const n = nodes.find((x) => x.id === id)!;
    return { x: COL_X[n.col], y: ROW_Y[n.row] };
  };

  /** Point on the border of node box `a` in the direction of `b` (so arrows stop at the box edge). */
  const anchor = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const ca = { x: a.x + W / 2, y: a.y + H / 2 };
    const cb = { x: b.x + W / 2, y: b.y + H / 2 };
    const dx = cb.x - ca.x;
    const dy = cb.y - ca.y;
    const scale = Math.min(Math.abs((W / 2) / (dx || 1e-9)), Math.abs((H / 2) / (dy || 1e-9)));
    return { x: ca.x + dx * scale, y: ca.y + dy * scale };
  };

  return (
    <figure className="rounded-lg border border-stone-200 bg-white p-2">
      <svg viewBox="0 0 848 288" className="h-auto w-full" role="img" aria-label="Graph path used for this recommendation">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#57534e" />
          </marker>
        </defs>
        {edges.map((e) => {
          const a = anchor(pos(e.from), pos(e.to));
          const b = anchor(pos(e.to), pos(e.from));
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={`${e.from}-${e.to}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a8a29e" strokeWidth="1.5" markerEnd="url(#arrow)" />
              <rect x={mx - e.label.length * 3.1 - 4} y={my - 8} width={e.label.length * 6.2 + 8} height="15" rx="3" fill="#fafaf9" />
              <text x={mx} y={my + 3} textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#57534e">
                {e.label}
              </text>
            </g>
          );
        })}
        {nodes.map((n) => {
          const c = NODE_COLORS[n.kind];
          const { x, y } = pos(n.id);
          return (
            <g key={n.id}>
              <title>{`${n.kind}: ${n.value}`}</title>
              <rect x={x} y={y} width={W} height={H} rx="12" fill={c.fill} stroke={c.stroke} strokeWidth={n.id === "rule" ? 2.5 : 1.5} />
              <text x={x + 12} y={y + 18} fontSize="9.5" fontWeight="700" fill={c.stroke} letterSpacing="0.04em">
                {n.kind}
              </text>
              <text x={x + 12} y={y + 37} fontSize="12" fill={c.text}>
                {truncate(n.value, 30)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="px-1 pt-1 text-[11px] text-stone-500">
        {source === "neo4j"
          ? "Path returned by the Neo4j query for this item (hover a node for its full value)."
          : "Same path from the local data package — Neo4j isn't connected, so this was not read from the graph."}
      </figcaption>
    </figure>
  );
}
