import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";
import { defineStep, defineSaga, runSaga } from "./saga.ts";

describe("Saga", () => {
  it("runs the execution function of the Step", async () => {
    // Arrange

    const execute = vi.fn();

    const step = defineStep({
      id: "step",
      dependsOn: [],
      execute,
    });

    const saga = defineSaga({ id: "test", steps: [step] });

    // Act

    await runSaga(saga, undefined);

    // Assert

    expect(execute).toHaveBeenCalled();
  });

  it("execute receives the input", async () => {
    // Arrange

    const onExecute = vi.fn();

    const step = defineStep({
      id: "echo",
      dependsOn: [],
      execute: (input: string) => onExecute(input),
    });

    const saga = defineSaga<string>({ id: "test", steps: [step] });

    // Act

    await runSaga(saga, "test input");

    // Assert

    expect(onExecute).toHaveBeenCalledWith("test input");
  });

  it("passes a synchronous dependency's output under its registered key", async () => {
    // Arrange

    const onCharge = vi.fn();

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => "reservation-42",
    });

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: (input: string, deps) => onCharge(input, deps),
    });

    const saga = defineSaga<string>({
      id: "checkout",
      steps: [reserveStock, charge],
    });

    // Act

    await runSaga(saga, "order-1");

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", {
      reserveStock: "reservation-42",
    });
  });

  it("passes a resolved async dependency output under its registered key", async () => {
    // Arrange

    const onCharge = vi.fn();

    const reserveStock = defineStep({
      id: "reserveStock",
      dependsOn: [],
      execute: () => Promise.resolve("reservation-42"),
    });

    const charge = defineStep({
      id: "charge",
      dependsOn: [reserveStock],
      execute: (input: string, deps) => {
        expectTypeOf(deps.reserveStock).toEqualTypeOf<string>();
        onCharge(input, deps);
      },
    });

    const saga = defineSaga<string>({
      id: "checkout",
      steps: [reserveStock, charge],
    });

    // Act

    await runSaga(saga, "order-1");

    // Assert

    expect(onCharge).toHaveBeenCalledWith("order-1", {
      reserveStock: "reservation-42",
    });
  });
});
