import type { Result } from "@praha/byethrow"

import { InMemoryStateStore } from "../src/adapters/state-store/in-memory.ts"
import { SagaRunner, type SagaRun, type SagaRunnerError } from "../src/runner.ts"
import type { Saga } from "../src/saga.ts"

export const node = (id: string) => ({ id })

export const runTestSaga = async <Input>(
  saga: Saga<Input>,
  input: Input,
): Result.ResultAsync<SagaRun<Input>, SagaRunnerError> => {
  const runner = new SagaRunner(new InMemoryStateStore<Input>())

  return await runner.runSaga(saga, input)
}
