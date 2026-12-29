import { DAG } from "./dag.ts"

const executeStep = Symbol("executeStep")

type StepRef = Step<string, never, unknown>
type Results = ReadonlyMap<StepRef, unknown>

export type Step<Id extends string, Input, Output> = {
  readonly id: Id
  readonly dependsOn: readonly StepRef[]
  readonly [executeStep]: (input: Input, results: Results) => Promise<Output>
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
}: {
  id: Id
  dependsOn: D
  execute: (input: Input, deps: NoInfer<DependencyOutputs<D>>) => Output
}): Step<Id, Input, Awaited<Output>> {
  const dependencies = Object.freeze([...dependsOn])

  const step: Step<Id, Input, Awaited<Output>> = {
    id,
    dependsOn: dependencies,

    [executeStep](input, results) {
      const entries = dependencies.map((dependency) => {
        if (!results.has(dependency)) {
          throw new Error(`Missing result for dependency: ${dependency.id}`)
        }

        return [dependency.id, results.get(dependency)] as const
      })

      const deps = Object.fromEntries(entries) as DependencyOutputs<D>
      return Promise.resolve(execute(input, deps))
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

export async function runSaga<Input>(saga: Saga<Input>, input: NoInfer<Input>): Promise<void> {
  const results = new Map<StepRef, unknown>()

  const stepIds = saga.steps.map((s) => s.id)
  const duplicatedStepIds = stepIds.filter((value, i) => stepIds.indexOf(value) !== i)

  if (duplicatedStepIds.length > 0) {
    throw new Error(`Duplicated step ids: ${duplicatedStepIds.join(", ")}`)
  }

  const dag = new DAG<Step<string, Input, unknown>>()

  type RunnableStep = Saga<Input>["steps"][number]

  const registered: ReadonlySet<StepRef> = new Set(saga.steps)
  const isRegistered = (step: StepRef): step is RunnableStep => registered.has(step)

  for (const step of saga.steps) {
    dag.addNode(step)

    step.dependsOn.forEach((dependency) => {
      if (!isRegistered(dependency)) {
        throw new Error(`Dependency is not registered in the saga: ${dependency.id}`)
      }

      dag.addEdge(dependency, step)
    })
  }

  for (const orderedStep of dag.topologicalSort()) {
    const output = await orderedStep[executeStep](input, results)
    results.set(orderedStep, output)
  }
}
