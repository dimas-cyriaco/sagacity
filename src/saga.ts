const executeStep = Symbol("executeStep");

type StepRef = Step<string, never, unknown>;
type Results = ReadonlyMap<StepRef, unknown>;

export type Step<Id extends string, Input, Output> = {
  readonly id: Id;
  readonly dependsOn: readonly StepRef[];
  readonly [executeStep]: (input: Input, results: Results) => Promise<Output>;
};

type OutputOf<S> = S extends Step<string, never, infer Output> ? Output : never;

type DependencyOutputs<D extends readonly StepRef[]> = {
  [S in D[number] as S["id"]]: OutputOf<S>;
};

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
  id: Id;
  dependsOn: D;
  execute: (input: Input, deps: NoInfer<DependencyOutputs<D>>) => Output;
}): Step<Id, Input, Awaited<Output>> {
  const dependencies = Object.freeze([...dependsOn]);

  const step: Step<Id, Input, Awaited<Output>> = {
    id,
    dependsOn: dependencies,

    [executeStep](input, results) {
      const entries = dependencies.map((dependency) => {
        if (!results.has(dependency)) {
          throw new Error(`Missing result for dependency: ${dependency.id}`);
        }

        return [dependency.id, results.get(dependency)] as const;
      });

      const deps = Object.fromEntries(entries) as DependencyOutputs<D>;
      return Promise.resolve(execute(input, deps));
    },
  };

  return Object.freeze(step);
}

export type Saga<Input> = {
  readonly id: string;
  readonly steps: readonly Step<string, Input, unknown>[];
};

export function defineSaga<Input>({ id, steps }: Saga<Input>): Saga<Input> {
  return Object.freeze({ id, steps: Object.freeze([...steps]) });
}

export async function runSaga<Input>(saga: Saga<Input>, input: NoInfer<Input>): Promise<void> {
  const results = new Map<StepRef, unknown>();

  for (const step of saga.steps) {
    const output = await step[executeStep](input, results);

    results.set(step, output);
  }
}

// type JSONPrimitive = string | number | boolean | null | undefined;
// type JSONValue = JSONPrimitive | JSONValue[] | { [key: string]: JSONValue };

// export type Step<T> = {
//   dependencies?: Dependencies<T>;
//   execute: (input: T, results: any) => unknown;
// };

// export type Dependencies<T> = Record<string, Step<T>>;
//
// export const createSaga = <T extends JSONValue | void = void>() => {
//   const steps: Step<T>[] = [];
//
//   return {
//     step: (deps: Dependencies<T>, execute: Step<T>["execute"]) => {
//       const step = {
//         dependencies: deps,
//         execute,
//       };
//       steps.push(step);
//       return step;
//     },
//     run: async (input: T): Promise<void> => {
//       const results = new Map<Step<T>, unknown>();
//
//       for (let step of [...steps]) {
//         const dependencyResults = Object.fromEntries(
//           Object.entries(step.dependencies || {}).map(
//             ([key, dependencyStep]) => {
//               const result = results.get(dependencyStep);
//
//               return [key, result];
//             },
//           ),
//         );
//
//         const result = await step.execute(input, dependencyResults);
//
//         results.set(step, result);
//       }
//     },
//   };
// };
