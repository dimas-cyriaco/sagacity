import { ErrorFactory } from "@praha/error-factory"

export class StepCycleDetectedError extends ErrorFactory({
  name: "StepCycleDetectedError",
  message: "Step cycle detected",
}) {}

export class DuplicatedStepIdsError extends ErrorFactory({
  name: "DuplicatedStepIdsError",
  message: ({ stepIds }) => `Duplicated step ids passed to saga: ${stepIds.join(", ")}`,
  fields: ErrorFactory.fields<{ stepIds: string[] }>(),
}) {}

export class MissingDependencyError extends ErrorFactory({
  name: "MissingDependencyError",
  message: ({ stepId, dependencyId }) =>
    `The '${dependencyId}' dependency passed to the '${stepId}' step is not registered`,
  fields: ErrorFactory.fields<{ stepId: string; dependencyId: string }>(),
}) {}

export class StepExecutionError extends ErrorFactory({
  name: "StepExecutionError",
  message: "An error ocurred while executing a step",
}) {}

export type SagaDefinitionError =
  | StepCycleDetectedError
  | DuplicatedStepIdsError
  | MissingDependencyError
  | StepExecutionError

export class MissingDependencyOutputError extends ErrorFactory({
  name: "MissingDependencyOutput",
  message: ({ dependencyId }) => `Output missing for dependency '${dependencyId}'`,
  fields: ErrorFactory.fields<{ dependencyId: string }>(),
}) {}

export type SagaExecutionError = MissingDependencyOutputError | StepExecutionError
