import { SpanStatusCode } from "@opentelemetry/api"
import { Result } from "@praha/byethrow"

import { DAG } from "./dag.ts"
import {
  DuplicatedStepIdsError,
  MissingDependencyError,
  MissingDependencyOutputError,
  StepCycleDetectedError,
  StepExecutionError,
  type SagaDefinitionError,
  type SagaExecutionError,
} from "./errors.ts"
import { tracer } from "./instrumentation.ts"
import { errorToString } from "./utils.ts"

const executeStep = Symbol("executeStep")
const compensateStep = Symbol("compensateStep")

type StepRef = Step<string, never, unknown>
type Results = ReadonlyMap<StepRef, unknown>

export type Step<Id extends string, Input, Output> = {
  readonly id: Id
  readonly dependsOn: readonly StepRef[]
  readonly [executeStep]: (
    input: Input,
    results: Results,
  ) => Promise<Result.Result<Output, SagaExecutionError>>
  readonly [compensateStep]: (output: unknown) => Promise<void>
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

    async [executeStep](input, results) {
      const dependencyOutputMappingResult = Result.sequence(dependencies, (dependency) => {
        if (!results.has(dependency)) {
          return Result.fail(new MissingDependencyOutputError())
        }

        return Result.succeed([dependency.id, results.get(dependency)] as const)
      })

      if (Result.isFailure(dependencyOutputMappingResult)) {
        return dependencyOutputMappingResult
      }

      const deps = Object.fromEntries(dependencyOutputMappingResult.value) as DependencyOutputs<D>

      return Result.try({
        try: async () => execute(input, deps),
        catch: (cause) => new StepExecutionError({ cause }),
      })
    },
    async [compensateStep](output: unknown) {
      if (!compensate) {
        return
      }

      return compensate(output as Awaited<Output>)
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
): Promise<Result.Result<void, SagaDefinitionError>> {
  return await tracer.startActiveSpan(
    "sagaz.run",
    {
      attributes: { "sagaz.saga.id": saga.id },
    },
    async (span): Promise<Result.Result<void, SagaDefinitionError>> => {
      try {
        const results = new Map<StepRef, unknown>()

        const stepIds = saga.steps.map((s) => s.id)
        const duplicatedStepIds = stepIds.filter((value, i) => stepIds.indexOf(value) !== i)

        if (duplicatedStepIds.length > 0) {
          return Result.fail(new DuplicatedStepIdsError({ stepIds: duplicatedStepIds }))
        }

        const dag = new DAG<Step<string, Input, unknown>>()

        type RunnableStep = Saga<Input>["steps"][number]

        const registered: ReadonlySet<StepRef> = new Set(saga.steps)
        const isRegistered = (step: StepRef): step is RunnableStep => registered.has(step)

        for (const step of saga.steps) {
          dag.addNode(step)

          for (const dependency of step.dependsOn) {
            if (!isRegistered(dependency)) {
              return Result.fail(new MissingDependencyError({ id: dependency.id }))
            }

            dag.addEdge(dependency, step)
          }
        }

        const sortResult = dag.topologicalSort()
        if (Result.isFailure(sortResult)) {
          return Result.fail(new StepCycleDetectedError())
        }

        for (const orderedStep of sortResult.value) {
          const stepResult = await orderedStep[executeStep](input, results)

          if (Result.isFailure(stepResult)) {
            const error = stepResult.error.cause

            span.addEvent("sagaz.step.failed", {
              "sagaz.step.id": orderedStep.id,
              "exception.message": errorToString(error),
            })

            for (const [step, result] of [...results.entries()].reverse()) {
              try {
                await step[compensateStep](result)
              } catch (error) {
                span.addEvent("sagaz.compensation.failed", {
                  "sagaz.step.id": step.id,
                  "exception.message": errorToString(error),
                })
              }
            }

            return Result.fail(
              new StepExecutionError({
                cause: error,
              }),
            )
          }

          results.set(orderedStep, stepResult.value)
        }
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR })

        if (error instanceof Error) {
          span.recordException(error)
        }

        throw error
      } finally {
        span.end()
      }

      return Result.succeed()
    },
  )
}
