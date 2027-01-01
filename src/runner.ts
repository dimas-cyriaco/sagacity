import { SpanStatusCode, type Span } from "@opentelemetry/api"
import { Result } from "@praha/byethrow"
import { ErrorFactory } from "@praha/error-factory"
import { UnexpectedError } from "@praha/error-factory/presets"

import type { StateStore } from "./adapters/state-store/interface.ts"
import { DAG } from "./dag.ts"
import {
  DuplicatedStepIdsError,
  StepCycleDetectedError,
  StepExecutionError,
  type SagaDefinitionError,
} from "./errors.ts"
import { tracer } from "./instrumentation.ts"
import {
  compensateStepSymbol,
  executeStepSymbol,
  type Saga,
  type Step,
  type StepRef,
} from "./saga.ts"
import { errorToString } from "./utils.ts"

export type SagaRun<Input> = {
  id: string
  input: Input
  sagaDefinition: Saga<Input>
}

export type SagaRunnerParams<SagaInput> = {
  store: StateStore<SagaInput>
}

export class RunNotFoundError extends ErrorFactory({
  name: "RunNotFoundError",
  message: "Run not found",
}) {}

export type SagaRunnerError =
  | RunNotFoundError
  | StepExecutionError
  | UnexpectedError
  | SagaDefinitionError

export class SagaRunner<SagaInput> {
  constructor(public readonly store: StateStore<SagaInput>) {}

  public async runSaga(
    saga: Saga<SagaInput>,
    input: SagaInput,
  ): Result.ResultAsync<SagaRun<SagaInput>, SagaRunnerError> {
    const executionResult = await tracer.withActiveSpan(
      "sagacity.run",
      {
        attributes: { "sagacity.saga.id": saga.id },
      },
      async (span): Result.ResultAsync<string, SagaRunnerError> => {
        return this.runSagaWithSpan(saga, input, span)
      },
    )

    if (Result.isFailure(executionResult)) {
      return Result.fail(executionResult.error)
    }

    return Result.succeed({ id: executionResult.value, input, sagaDefinition: saga })
  }

  private async saveRun(input: SagaInput, saga: Saga<SagaInput>) {
    const result = await this.store.saveRun({
      input,
      sagaDefinition: saga,
    })

    const mappedResult = Result.pipe(
      result,
      Result.mapError(() => new UnexpectedError()),
    )
    return mappedResult
  }

  public async getRun(
    sagaId: string,
    runId: string,
  ): Result.ResultAsync<SagaRun<SagaInput>, SagaRunnerError> {
    return Result.pipe(
      await this.store.getRun(sagaId, runId),
      Result.mapError(() => new RunNotFoundError()),
    )
  }

  private async runSagaWithSpan(
    saga: Saga<SagaInput>,
    input: SagaInput,
    span: Span,
  ): Result.ResultAsync<string, SagaRunnerError> {
    const stepOutputs = new Map<StepRef, unknown>()

    const duplicatedStepIds = this.findDuplicatedSteps(saga)

    if (duplicatedStepIds.length > 0) {
      const error = new DuplicatedStepIdsError({ stepIds: duplicatedStepIds })

      this.markSpanFailed(span, error)

      return Result.fail(error)
    }

    const dagResult = DAG.fromSaga(saga)
    if (Result.isFailure(dagResult)) {
      this.markSpanFailed(span, dagResult.error)

      return dagResult
    }

    const dag = dagResult.value

    const sortResult = dag.topologicalSort()
    if (Result.isFailure(sortResult)) {
      const cause = new StepCycleDetectedError()

      this.markSpanFailed(span, cause)

      return Result.fail(cause)
    }

    const saveRunResult = await this.saveRun(input, saga)

    if (Result.isFailure(saveRunResult)) {
      this.markSpanFailed(span, saveRunResult.error)
      return saveRunResult
    }

    const executionResults = await Result.sequence(sortResult.value, async (orderedStep) => {
      const stepResult = await this.executeStep<SagaInput>(orderedStep, input, stepOutputs, span)

      if (Result.isFailure(stepResult)) {
        for (const [step, result] of [...stepOutputs.entries()].reverse()) {
          await this.compensateStep(step, result, span)
        }

        return stepResult
      }

      stepOutputs.set(orderedStep, stepResult.value)

      return stepResult
    })

    if (Result.isFailure(executionResults)) {
      return executionResults
    }

    return Result.succeed(saveRunResult.value)
  }

  private findDuplicatedSteps(saga: Saga<SagaInput>): string[] {
    const stepIds = saga.steps.map((s) => s.id)

    const duplicatedStepIds = stepIds.filter((value, i) => stepIds.indexOf(value) !== i)

    return duplicatedStepIds
  }

  private markSpanFailed(span: Span, error: Error, stepId?: string) {
    span.setStatus({ code: SpanStatusCode.ERROR })
    span.setAttribute("error.type", error.name)
    span.setAttribute("sagacity.failed_step.id", stepId)
  }

  private async executeStep<Input>(
    orderedStep: Step<string, Input, unknown>,
    input: Input,
    stepOutputs: Map<StepRef, unknown>,
    span: Span,
    // oxlint-disable-next-line byethrow/no-ambiguous-success-type
  ): Result.ResultAsync<unknown, StepExecutionError> {
    const stepResult = await orderedStep[executeStepSymbol](input, stepOutputs)

    if (Result.isFailure(stepResult)) {
      const error = stepResult.error.cause

      this.markSpanFailed(span, stepResult.error, orderedStep.id)

      return Result.fail(
        new StepExecutionError({
          cause: error,
        }),
      )
    }

    return stepResult
  }

  async compensateStep(step: StepRef, result: unknown, span: Span) {
    const compensationResult = await step[compensateStepSymbol](result)

    if (Result.isFailure(compensationResult)) {
      span.addEvent("sagacity.compensation.failed", {
        "sagacity.step.id": step.id,
        "exception.message": errorToString(compensationResult.error.cause),
      })
    }
  }
}
