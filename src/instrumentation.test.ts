import { context, SpanStatusCode, trace } from "@opentelemetry/api"
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks"
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace"
import { afterAll, beforeAll, beforeEach, expect, it } from "vite-plus/test"

import { runTestSaga } from "../tests/helpers.ts"
import { defineStep, defineSaga } from "./saga.ts"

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
      provider.getTracer("sagacity.test").startSpan("test.ship").end()
    },
  })

  const saga = defineSaga({ id: "checkout", steps: [ship] })

  // Act

  await runTestSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("test.ship", {
    parent: "sagacity.run",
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

  await runTestSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagacity.run", {
    status: SpanStatusCode.ERROR,
    attributes: {
      "error.type": "StepExecutionError",
      "sagacity.failed_step.id": "ship",
      "sagacity.saga.id": "checkout",
    },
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

  await runTestSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagacity.run", {
    events: [
      {
        name: "sagacity.compensation.failed",
        attributes: {
          "sagacity.step.id": "charge",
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

  await runTestSaga(saga, undefined)

  // Assert

  const spans = exporter.getFinishedSpans()

  expect(spans).toHaveSpan("sagacity.run", {
    status: SpanStatusCode.ERROR,
    attributes: {
      "error.type": "MissingDependencyError",
      "sagacity.saga.id": "checkout",
    },
  })
})
