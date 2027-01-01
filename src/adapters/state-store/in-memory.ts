import { randomUUID } from "node:crypto"

import { Result } from "@praha/byethrow"

import type { SagaRun } from "../../runner.ts"
import { type StateStoreError, type StateStore, KeyNotFoundError } from "./interface.ts"

export type StateStorePayload<Input> = SagaRun<Input>

export class InMemoryStateStore<Input> implements StateStore<Input> {
  private storage: Record<string, StateStorePayload<Input>> = {}

  async saveRun(run: SagaRun<Input>): Result.ResultAsync<string, StateStoreError> {
    const runId = randomUUID()
    const { input, sagaDefinition } = run

    const key = this.buildKey(sagaDefinition.id, runId)

    this.storage[key] = {
      id: runId,
      input,
      sagaDefinition,
    }

    return Result.succeed(runId)
  }

  public async getRun(
    sagaId: string,
    runId: string,
  ): Result.ResultAsync<SagaRun<Input>, StateStoreError> {
    const key = this.buildKey(sagaId, runId)

    const value = this.storage[key]
    if (!value) {
      return Result.fail(new KeyNotFoundError({ key }))
    }

    return Result.succeed(value)
  }

  private buildKey(sagaId: string, runId: string): string {
    return `sagacity.${sagaId}.run.${runId}`
  }
}
