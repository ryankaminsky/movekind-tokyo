import { describe, expect, it } from "vitest";

import { itemProvenanceCypher, planProvenanceCypher } from "@/lib/cypher";

describe("copy-ready Cypher", () => {
  it("inlines the ward and rule so it runs as pasted", () => {
    const q = itemProvenanceCypher("meguro", "meguro-sofa-two-plus");
    expect(q).toContain('{slug: "meguro"}');
    expect(q).toContain('{id: "meguro-sofa-two-plus"}');
    expect(q).toContain("SUPPORTS");
    expect(q).not.toContain("$");
  });

  it("escapes quotes and de-duplicates plan rule ids", () => {
    const q = planProvenanceCypher("meguro", ["a", "a", 'b"x']);
    expect(q).toContain('WHERE r.id IN ["a", "b\\"x"]');
  });
});
