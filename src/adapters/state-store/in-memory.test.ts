import { Result } from "@praha/byethrow"
import { describe, expect, it } from "vite-plus/test"

import { defineStep, defineSaga } from "../../saga.ts"
import { InMemoryStateStore } from "./in-memory.ts"
import { KeyNotFoundError } from "./interface.ts"

describe("InMemoryPersistence", () => {
  it("returns a distinct run ID for each save of the same saga and input", async () => {
    // Arrange

    const persistence = new InMemoryStateStore<string>()

    const ship = defineStep({
      id: "ship",
      dependsOn: [],
      execute: () => "shipped",
    })

    const sagaDefinition = defineSaga<string>({
      id: "checkout",
      steps: [ship],
    })

    const run = { id: "42", sagaDefinition, input: "order-42" }

    // Act

    const first = await persistence.saveRun(run)
    const second = await persistence.saveRun(run)

    // Assert

    expect(first).toBeSuccess((firstRunId) => {
      expect(second).toBeSuccess((secondRunId) => {
        expect(secondRunId).not.toBe(firstRunId)
      })
    })
  })

  it("retrieves a saved run by saga ID and the returned run ID", async () => {
    // Arrange

    const store = new InMemoryStateStore<string>()
    const ship = defineStep({
      id: "ship",
      dependsOn: [],
      execute: () => "shipped",
    })
    const sagaDefinition = defineSaga<string>({
      id: "checkout",
      steps: [ship],
    })
    // oxlint-disable-next-line byethrow/prefer-result-matchers
    const runId = await Result.unwrap(
      store.saveRun({ id: "42", sagaDefinition, input: "order-42" }),
    )

    // Act

    const result = await store.getRun(sagaDefinition.id, runId)

    // Assert

    expect(result).toBeSuccess((run) => {
      expect(run).toEqual({
        id: runId,
        sagaDefinition,
        input: "order-42",
      })
    })
  })

  it("rejects a valid run ID under the wrong saga ID", async () => {
    // Arrange

    const store = new InMemoryStateStore<string>()
    const ship = defineStep({
      id: "ship",
      dependsOn: [],
      execute: () => "shipped",
    })
    const sagaDefinition = defineSaga<string>({
      id: "checkout",
      steps: [ship],
    })
    const saved = await store.saveRun({
      id: "42",
      sagaDefinition,
      input: "order-42",
    })

    // Act

    const result = await Result.pipe(
      saved,
      Result.andThen((runId) => store.getRun("returns", runId)),
    )

    // Assert

    expect(saved).toBeSuccess()
    expect(result).toBeFailure((error) => {
      expect(error).toBeInstanceOf(KeyNotFoundError)
    })
  })
})
