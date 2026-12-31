import { Result } from "@praha/byethrow"

import {
  MissingDependencyOutputError,
  StepExecutionError,
  type SagaExecutionError,
} from "./errors.ts"

export const executeStepSymbol = Symbol("executeStep")
export const compensateStepSymbol = Symbol("compensateStep")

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
