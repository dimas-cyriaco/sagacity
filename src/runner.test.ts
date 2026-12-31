import { describe, expect, it, vi } from "vite-plus/test"

import { InMemoryStateStore } from "./adapters/state-store/in-memory.ts"
import { MissingDependencyError } from "./errors.ts"
import { SagaRunner } from "./runner.ts"
import { defineStep, defineSaga } from "./saga.ts"

describe("SagaRunner", () => {
  it("executes a saga with the supplied input", async () => {
    // Arrange

    type Input = { orderId: string }

    const shippedOrderIds: string[] = []
    const runner = new SagaRunner(new InMemoryStateStore<Input>())

    const ship = defineStep({
      id: "ship",
      dependsOn: [],
      execute: ({ orderId }: Input) => {
        shippedOrderIds.push(orderId)
      },
    })

    const saga = defineSaga<Input>({
      id: "checkout",
      steps: [ship],
    })

    // Act

    await runner.runSaga(saga, { orderId: "order-42" })

    // Assert

    expect(shippedOrderIds).toEqual(["order-42"])
  })

  it("rejects an invalid saga without saving a run", async () => {
    const store = new InMemoryStateStore<undefined>()
    const saveRun = vi.spyOn(store, "saveRun")
    const runner = new SagaRunner(store)

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => "reservation-42",
    })
    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: () => "charge-42",
    })
    const saga = defineSaga<undefined>({ id: "checkout", steps: [charge] })

    const result = await runner.runSaga(saga, undefined)

    expect(result).toBeFailure((error) => {
      expect(error).toBeInstanceOf(MissingDependencyError)
    })
    expect(saveRun).not.toHaveBeenCalled()
  })
})
