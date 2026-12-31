import { describe, expect, it } from "vite-plus/test"

import { InMemoryStateStore } from "./adapters/state-store/in-memory.ts"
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
})
