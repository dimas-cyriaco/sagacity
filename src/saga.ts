import { SpanStatusCode, type Span } from "@opentelemetry/api"
import { Result } from "@praha/byethrow"

import { DAG } from "./dag.ts"
import {
  DuplicatedStepIdsError,
  MissingDependencyOutputError,
  StepCycleDetectedError,
  StepExecutionError,
  type SagaDefinitionError,
  type SagaExecutionError,
} from "./errors.ts"
import { tracer } from "./instrumentation.ts"
import { errorToString } from "./utils.ts"

const executeStepSymbol = Symbol("executeStep")
const compensateStepSymbol = Symbol("compensateStep")

export type StepRef = Step<string, never, unknown>
export type Outputs = ReadonlyMap<StepRef, unknown>

export type Step<Id extends string, Input, Output> = {
  readonly id: Id
  readonly dependsOn: readonly StepRef[]
  readonly [executeStepSymbol]: (
    input: Input,
    outputs: Outputs,
  ) => Result.ResultAsync<Output, SagaExecutionError>
  readonly [compensateStepSymbol]: (output: unknown) => Result.ResultAsync<void, SagaExecutionError>
}

type OutputOf<S> = S extends Step<string, never, infer Output> ? Output : never

type DependencyOutputs<D extends readonly StepRef[]> = {
  [S in D[number] as S["id"]]: OutputOf<S>
}

export function defineStep<
  const Id extends string,
  const D extends readonly StepRef[],
  Input,
  Output,
>({
  id,
  dependsOn,
  execute,
  compensate,
}: {
  id: Id
  dependsOn: D
  execute: (input: Input, deps: NoInfer<DependencyOutputs<D>>) => Output
  compensate?: (output: Awaited<Output>) => Promise<void>
}): Step<Id, Input, Awaited<Output>> {
  const dependencies = Object.freeze([...dependsOn])

  const step: Step<Id, Input, Awaited<Output>> = {
    id,
    dependsOn: dependencies,

    async [executeStepSymbol](input, stepOutputs) {
      const dependencyOutputMappingResult = Result.sequence(dependencies, (dependency) => {
        if (!stepOutputs.has(dependency)) {
          const cause = new MissingDependencyOutputError({ dependencyId: dependency.id })
          return Result.fail(new StepExecutionError({ cause }))
        }

        return Result.succeed([dependency.id, stepOutputs.get(dependency)] as const)
      })

      if (Result.isFailure(dependencyOutputMappingResult)) {
        return dependencyOutputMappingResult
      }

      const dependencyOutputs = Object.fromEntries(
        dependencyOutputMappingResult.value,
      ) as DependencyOutputs<D>

      return Result.try({
        try: async () => execute(input, dependencyOutputs),
        catch: (cause) => new StepExecutionError({ cause }),
      })
    },
    async [compensateStepSymbol](output: unknown) {
      if (!compensate) {
        return Result.succeed()
      }

      // return compensate(output as Awaited<Output>)
      return Result.try({
        try: async () => compensate(output as Awaited<Output>),
        catch: (cause) => new StepExecutionError({ cause }),
      })
    },
  }

  return Object.freeze(step)
}

export type Saga<Input> = {
  readonly id: string
  readonly steps: readonly Step<string, Input, unknown>[]
}

export function defineSaga<Input>({ id, steps }: Saga<Input>): Saga<Input> {
  return Object.freeze({ id, steps: Object.freeze([...steps]) })
}

export async function runSaga<Input>(
  saga: Saga<Input>,
  input: NoInfer<Input>,
): Result.ResultAsync<void, SagaDefinitionError> {
  return await tracer.withActiveSpan(
    "sagaz.run",
    {
      attributes: { "sagaz.saga.id": saga.id },
    },
    async (span): Result.ResultAsync<void, SagaDefinitionError> => {
      const stepOutputs = new Map<StepRef, unknown>()

      const duplicatedStepIds = findDuplicatedSteps(saga)

      if (duplicatedStepIds.length > 0) {
        const error = new DuplicatedStepIdsError({ stepIds: duplicatedStepIds })

        markSpanFailed(span, error)

        return Result.fail(error)
      }

      const dagResult = DAG.fromSaga(saga)
      if (Result.isFailure(dagResult)) {
        markSpanFailed(span, dagResult.error)

        return dagResult
      }

      const dag = dagResult.value

      const sortResult = dag.topologicalSort()
      if (Result.isFailure(sortResult)) {
        markSpanFailed(span, sortResult.error)

        return Result.fail(new StepCycleDetectedError())
      }

      const executionResults = await Result.sequence(sortResult.value, async (orderedStep) => {
        const stepResult = await executeStep<Input>(orderedStep, input, stepOutputs, span)

        if (Result.isFailure(stepResult)) {
          for (const [step, result] of [...stepOutputs.entries()].reverse()) {
            await compensateStep(step, result, span)
          }

          return stepResult
        }

        stepOutputs.set(orderedStep, stepResult.value)

        return stepResult
      })

      if (Result.isFailure(executionResults)) {
        markSpanFailed(span, executionResults.error)

        return executionResults
      }

      return Result.succeed()
    },
  )
}

function markSpanFailed(span: Span, error: Error) {
  span.setStatus({ code: SpanStatusCode.ERROR })
  span.recordException(error.cause instanceof Error ? error.cause : error)
}

async function executeStep<Input>(
  orderedStep: Step<string, Input, unknown>,
  input: Input,
  stepOutputs: Map<StepRef, unknown>,
  span: Span,
  // oxlint-disable-next-line byethrow/no-ambiguous-success-type
): Result.ResultAsync<unknown, StepExecutionError> {
  const stepResult = await orderedStep[executeStepSymbol](input, stepOutputs)

  if (Result.isFailure(stepResult)) {
    const error = stepResult.error.cause

    span.addEvent("sagaz.step.failed", {
      "sagaz.step.id": orderedStep.id,
      "exception.message": errorToString(error),
    })

    return Result.fail(
      new StepExecutionError({
        cause: error,
      }),
    )
  }

  return stepResult
}

async function compensateStep(step: StepRef, result: unknown, span: Span) {
  const compensationResult = await step[compensateStepSymbol](result)

  if (Result.isFailure(compensationResult)) {
    span.addEvent("sagaz.compensation.failed", {
      "sagaz.step.id": step.id,
      "exception.message": errorToString(compensationResult.error.cause),
    })
  }
}

function findDuplicatedSteps<Input>(saga: Saga<Input>): string[] {
  const stepIds = saga.steps.map((s) => s.id)

  const duplicatedStepIds = stepIds.filter((value, i) => stepIds.indexOf(value) !== i)

  return duplicatedStepIds
}
