import { context, SpanStatusCode, trace } from "@opentelemetry/api"
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks"
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace"
import { afterAll, beforeAll, beforeEach, expect, it } from "vite-plus/test"

import { defineStep, defineSaga, runSaga } from "./saga.ts"

const exporter = new InMemorySpanExporter()
const provider = new TracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter })],
})

beforeAll(() => {
  trace.setGlobalTracerProvider(provider)
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
})

beforeEach(() => {
  exporter.reset()
})

afterAll(async () => {
  context.disable()
  trace.disable()
  await provider.shutdown()
})

it("propagates the Run span to an async Step", async () => {
  // Arrange

  const ship = defineStep({
    id: "ship",
    dependsOn: [],
    execute: async () => {
      await Promise.resolve()
      provider.getTracer("sagaz.test").startSpan("test.ship").end()
    },
  })

  const saga = defineSaga({ id: "checkout", steps: [ship] })

  // Act

  await runSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("test.ship", {
    parent: "sagaz.run",
  })
})

it("records a Step failure on the Run span", async () => {
  // Arrange

  const ship = defineStep({
    id: "ship",
    dependsOn: [],
    execute: () => {
      throw new Error("Timeout")
    },
  })

  const saga = defineSaga({ id: "checkout", steps: [ship] })

  // Act

  await runSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagaz.run", {
    status: SpanStatusCode.ERROR,
    events: [
      { name: "exception", attributes: { "exception.message": "Timeout" } },
      { name: "sagaz.step.failed", attributes: { "sagaz.step.id": "ship" } },
    ],
  })
})

it("records a compensation failure on the Run span", async () => {
  // Arrange

  const charge = defineStep({
    id: "charge",
    dependsOn: [],
    execute: () => "charge-42",
    compensate: async () => {
      throw new Error("Refund unavailable")
    },
  })

  const ship = defineStep({
    id: "ship",
    dependsOn: [charge],
    execute: () => {
      throw new Error("Timeout")
    },
  })

  const saga = defineSaga({ id: "checkout", steps: [charge, ship] })

  // Act

  await runSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagaz.run", {
    events: [
      {
        name: "sagaz.compensation.failed",
        attributes: {
          "sagaz.step.id": "charge",
          "exception.message": "Refund unavailable",
        },
      },
    ],
  })
})

it("records a Saga definition failure on the Run span", async () => {
  // Arrange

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

  const saga = defineSaga({ id: "checkout", steps: [charge] })

  // Act

  await runSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagaz.run", {
    status: SpanStatusCode.ERROR,
    events: [
      {
        name: "exception",
        attributes: {
          "exception.message":
            "The 'reserveStock' dependency passed to the 'charge' step is not registered",
        },
      },
    ],
  })
})
