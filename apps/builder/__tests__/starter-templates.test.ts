import { compileFlowSpec } from "@chatbotx.io/flow-config"
import { describe, expect, it } from "vitest"
import { RUSSIAN_STARTER_TEMPLATES } from "../src/features/starter-templates/starter-pack"

describe("Built-in Russian Starter Templates (10 proven market funnels)", () => {
  it("compiles all 10 starter templates into valid React Flow node/edge graphs", () => {
    expect(RUSSIAN_STARTER_TEMPLATES).toHaveLength(10)

    const emptyCtx = {
      templatesByName: new Map(),
      customFieldsByName: new Map(),
      flowsByName: new Map(),
    }

    for (const tpl of RUSSIAN_STARTER_TEMPLATES) {
      const compiled = compileFlowSpec(tpl.flowSpec, emptyCtx)
      expect(compiled.nodes.length).toBeGreaterThanOrEqual(2)
      expect(compiled.edges.length).toBeGreaterThanOrEqual(1)
      expect(compiled.startNodeId).toBeTruthy()
    }
  })
})
