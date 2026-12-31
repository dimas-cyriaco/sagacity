import type { Result } from "@praha/byethrow"
import { ErrorFactory } from "@praha/error-factory"
import type { UnexpectedError } from "@praha/error-factory/presets"

import type { SagaRun } from "../../runner.ts"

export interface StateStore<Input> {
  saveRun(run: Omit<SagaRun<Input>, "id">): Result.ResultAsync<string, StateStoreError>
  getRun(sagaId: string, runId: string): Result.ResultAsync<SagaRun<Input>, StateStoreError>
}

export class KeyNotFoundError extends ErrorFactory({
  name: "KeyNotFound",
  message: ({ key }) => `Key not found: ${key}`,
  fields: ErrorFactory.fields<{ key: string }>(),
}) {}

export type StateStoreError = KeyNotFoundError | UnexpectedError
