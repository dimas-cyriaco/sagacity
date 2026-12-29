import { ErrorFactory } from "@praha/error-factory"

export class StepCycleDetectedError extends ErrorFactory({
  name: "StepCycleDetectedError",
  message: "Step cycle detected",
}) {}

export class DuplicatedStepIdsError extends ErrorFactory({
  name: "DuplicatedStepIdsError",
  message: "Duplicated step ids passed to Saga",
  fields: ErrorFactory.fields<{ stepIds: string[] }>(),
}) {}

export class MissingDependencyError extends ErrorFactory({
  name: "MissingDependencyError",
  message: "A dependency passed to a Step is not registered",
  fields: ErrorFactory.fields<{ id: string }>(),
}) {}

export class StepExecutionError extends ErrorFactory({
  name: "StepExecutionError",
  message: "An error ocurred while executing a step",
}) {}

export type SagaError =
  | StepCycleDetectedError
  | DuplicatedStepIdsError
  | MissingDependencyError
  | StepExecutionError
