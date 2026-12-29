import { context, trace } from "@opentelemetry/api"
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks"
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace"
import { expect, it } from "vite-plus/test"

import { defineStep, defineSaga, runSaga } from "./saga.ts"

it("propagates the Run span to Steps and records execution and compensation failures", async () => {
  // Arrange

  const exporter = new InMemorySpanExporter()
  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  })
  const contextManager = new AsyncLocalStorageContextManager().enable()
  const attempts: string[] = []
  const failure = new Error("Timeout")

  const reserveStock = defineStep({
    id: "reserveStock",
    dependsOn: [],
    execute: () => "reservation-42",
    compensate: async () => {
      attempts.push("releaseStock")
    },
  })

  const charge = defineStep({
    id: "charge",
    dependsOn: [reserveStock],
    execute: () => "charge-42",
    compensate: async () => {
      attempts.push("refundPayment")
      throw new Error("Refund unavailable")
    },
  })

  const ship = defineStep({
    id: "ship",
    dependsOn: [charge],
    execute: async () => {
      await Promise.resolve()
      provider.getTracer("sagaz.test").startSpan("test.ship").end()
      throw failure
    },
  })

  const saga = defineSaga({
    id: "checkout",
    steps: [reserveStock, charge, ship],
  })

  const providerRegistered = trace.setGlobalTracerProvider(provider)
  const contextRegistered = context.setGlobalContextManager(contextManager)

  try {
    expect(providerRegistered).toBe(true)
    expect(contextRegistered).toBe(true)

    // Act

    const result = await runSaga(saga, undefined)

    // Assert

    expect(result).toBeFailure((error) => {
      expect(error.message).toBe("An error ocurred while executing a step")
      expect(error.cause).toBe(failure)
    })
    expect(attempts).toEqual(["refundPayment", "releaseStock"])

    const spans = exporter.getFinishedSpans()
    const runSpan = spans.find(({ name }) => name === "sagaz.run")
    const shipSpan = spans.find(({ name }) => name === "test.ship")

    expect(shipSpan?.parentSpanContext).toMatchObject({
      spanId: runSpan?.spanContext().spanId,
    })

    expect(runSpan?.events.find(({ name }) => name === "sagaz.step.failed")).toMatchObject({
      attributes: { "sagaz.step.id": "ship" },
    })
    expect(runSpan?.events.find(({ name }) => name === "sagaz.compensation.failed")).toMatchObject({
      attributes: {
        "sagaz.step.id": "charge",
        "exception.message": "Refund unavailable",
      },
    })
  } finally {
    context.disable()
    trace.disable()
    await provider.shutdown()
  }
})
