import { Result } from "@praha/byethrow"
import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test"

import { runTestSaga } from "../tests/helpers.ts"
import { InMemoryStateStore } from "./adapters/state-store/in-memory.ts"
import { SagaRunner } from "./runner.ts"
import { defineStep, defineSaga } from "./saga.ts"

describe("Saga", () => {
  it("runs the execution function of the Step", async () => {
    // Arrange

    const execute = vi.fn()

    const step = defineStep({
      id: "step",
      dependsOn: [],
      execute,
    })

    const saga = defineSaga({ id: "test", steps: [step] })

    // Act

    await runTestSaga(saga, undefined)

    // Assert

    expect(execute).toHaveBeenCalled()
  })

  it("execute receives the input", async () => {
    // Arrange

    const onExecute = vi.fn()

    const step = defineStep({
      id: "echo",
      dependsOn: [],
      execute: (input: string) => onExecute(input),
    })

    const saga = defineSaga<string>({ id: "test", steps: [step] })

    // Act

    await runTestSaga(saga, "test input")

    // Assert

    expect(onExecute).toHaveBeenCalledWith("test input")
  })

  it("passes a synchronous dependency's output under its registered key", async () => {
    // Arrange

    const onCharge = vi.fn()

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => "reservation-42",
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: (input: string, deps) => onCharge(input, deps),
    })

    const saga = defineSaga<string>({
      id: "checkout",
      steps: [reserveStock, charge],
    })

    // Act

    await runTestSaga(saga, "order-1")

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", {
      reserveStock: "reservation-42",
    })
  })

  it("passes a resolved async dependency output under its registered key", async () => {
    // Arrange

    const onCharge = vi.fn()

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => Promise.resolve("reservation-42"),
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: (input: string, deps) => {
        expectTypeOf(deps.reserveStock).toEqualTypeOf<string>()
        onCharge(input, deps)
      },
    })

    const saga = defineSaga<string>({
      id: "checkout",
      steps: [reserveStock, charge],
    })

    // Act

    await runTestSaga(saga, "order-1")

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", {
      reserveStock: "reservation-42",
    })
  })

  it("rejects an unlisted dependency before executing any step", async () => {
    // Arrange

    const execute = vi.fn()

    const recordOrder = defineStep({
      id: "recordOrder",
      dependsOn: [],
      execute,
    })

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute,
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute,
    })

    const saga = defineSaga({
      id: "checkout",
      steps: [recordOrder, charge],
    })

    // Act

    const result = await runTestSaga(saga, undefined)

    // Assert

    expect(result).toBeFailure((error) => {
      expect(error.message).toBe(
        "The 'reserveStock' dependency passed to the 'charge' step is not registered",
      )
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it("rejects two steps with the same ID before executing either", async () => {
    // Arrange

    const execute = vi.fn()

    const first = defineStep({ id: "reserveStock", dependsOn: [], execute })
    const second = defineStep({ id: "reserveStock", dependsOn: [], execute })

    const saga = defineSaga({ id: "checkout", steps: [first, second] })

    // Act

    const result = await runTestSaga(saga, undefined)

    // Assert

    expect(result).toBeFailure((error) => {
      expect(error.message).toBe("Duplicated step ids passed to saga: reserveStock")
    })
    expect(execute).not.toHaveBeenCalled()
  })

  it("runs dependent steps that require different fields of the saga input", async () => {
    // Arrange

    const onCharge = vi.fn()

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: ({ sku }: { sku: string }) => `reservation:${sku}`,
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: ({ orderId }: { orderId: string }, deps) => {
        onCharge(orderId, deps.reserveStock)
      },
    })

    const saga = defineSaga<{ sku: string; orderId: string }>({
      id: "checkout",
      steps: [charge, reserveStock],
    })

    // Act

    await runTestSaga(saga, { sku: "sku-42", orderId: "order-1" })

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", "reservation:sku-42")
  })

  it("reuses the same dependency in sagas with different input shapes", async () => {
    // Arrange

    const onCharge = vi.fn()
    const onShipReplacement = vi.fn()

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: ({ sku }: { sku: string }) => `reservation:${sku}`,
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: ({ orderId }: { orderId: string }, deps) => {
        onCharge(orderId, deps.reserveStock)
      },
    })

    const shipReplacement = defineStep({
      id: "shipReplacement",
      dependsOn: [reserveStock],
      execute: ({ returnId }: { returnId: string }, deps) => {
        onShipReplacement(returnId, deps.reserveStock)
      },
    })

    const checkout = defineSaga<{ sku: string; orderId: string }>({
      id: "checkout",
      steps: [reserveStock, charge],
    })

    const replacement = defineSaga<{ sku: string; returnId: string }>({
      id: "replacement",
      steps: [reserveStock, shipReplacement],
    })

    // Act

    await runTestSaga(checkout, { sku: "sku-42", orderId: "order-1" })
    await runTestSaga(replacement, { sku: "sku-99", returnId: "return-1" })

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", "reservation:sku-42")
    expect(onShipReplacement).toHaveBeenCalledWith("return-1", "reservation:sku-99")
  })

  it("compensates completed steps in reverse order with their outputs", async () => {
    // Arrange

    const compensated: { action: string; output: string }[] = []
    const failure = new Error("Shipping unavailable")

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => "reservation-42",
      compensate: (output) => {
        compensated.push({ action: "releaseStock", output })
        return Promise.resolve()
      },
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: () => "charge-42",
      compensate: (output) => {
        compensated.push({ action: "refundPayment", output })
        return Promise.resolve()
      },
    })

    const ship = defineStep({
      id: "ship",
      dependsOn: [charge],
      execute: () => {
        throw failure
      },
    })

    const saga = defineSaga({
      id: "checkout",
      steps: [reserveStock, charge, ship],
    })

    // Act

    const result = await runTestSaga(saga, undefined)

    // Assert

    expect(result).toBeFailure((error) => {
      expect(error.message).toBe("An error ocurred while executing a step")
      expect(error.cause).toBe(failure)
    })
    expect(compensated).toEqual([
      { action: "refundPayment", output: "charge-42" },
      { action: "releaseStock", output: "reservation-42" },
    ])
  })

  it("continues compensation when a compensation fails", async () => {
    // Arrange

    const attempts: string[] = []

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => "reservation-42",
      compensate: () => {
        attempts.push("releaseStock")
        return Promise.resolve()
      },
    })

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: () => "charge-42",
      compensate: () => {
        attempts.push("refundPayment")
        return Promise.reject(new Error("Refund unavailable"))
      },
    })

    const ship = defineStep({
      id: "ship",
      dependsOn: [charge],
      execute: () => {
        throw new Error("Shipping unavailable")
      },
    })

    const saga = defineSaga({
      id: "checkout",
      steps: [reserveStock, charge, ship],
    })

    // Act

    const result = await runTestSaga(saga, undefined)

    // Assert

    expect(result).toBeFailure((error) => {
      expect(error.message).toBe("An error ocurred while executing a step")
    })
    expect(attempts).toEqual(["refundPayment", "releaseStock"])
  })

  it("reads a run by ID from a new runner", async () => {
    // Arrange

    type Input = { orderId: string }

    const stateStore = new InMemoryStateStore<Input>()
    const runner = new SagaRunner(stateStore)

    const ship = defineStep({
      id: "ship",
      dependsOn: [],
      execute: () => {},
    })

    const saga = defineSaga<{ orderId: string }>({
      id: "checkout",
      steps: [ship],
    })

    // Act

    const runResult = await runner.runSaga(saga, { orderId: "order-42" })

    const newRunner = new SagaRunner(stateStore)
    // oxlint-disable-next-line byethrow/prefer-result-matchers
    const getResult = await newRunner.getRun(saga.id, Result.unwrap(runResult)?.id)

    // Assert

    expect(runResult).toBeSuccess(({ id: originalId }) => {
      expect(getResult).toBeSuccess(({ id: retrievedId }) => {
        expect(retrievedId).toEqual(originalId)
      })
    })
  })
})
