import type { Attributes, SpanStatusCode } from "@opentelemetry/api"
import type { ReadableSpan } from "@opentelemetry/sdk-trace"
import type { MatcherState } from "vite-plus/test"

type SpanExpectation = {
  status?: SpanStatusCode
  parent?: string
  attributes?: Attributes
  events?: readonly { name: string; attributes?: Attributes }[]
}

declare module "vite-plus/test" {
  interface Matchers<R, T> {
    toHaveSpan(name: string, expected?: SpanExpectation): R
  }
}

export const opentelemetryMatchers = {
  toHaveSpan(
    this: MatcherState,
    spans: readonly ReadableSpan[],
    name: string,
    expected: SpanExpectation = {},
  ) {
    const matches = spans.filter((span) => span.name === name)

    if (matches.length !== 1) {
      const spanNames = spans.map((span) => span.name)

      return {
        pass: false,
        message: () => {
          return `Expected exactly one span named '${name}', found ${matches.length}. Captured: ${spanNames.join(", ") || "(none)"}`
        },
      }
    }

    const span = matches[0]
    const parentContext = span.parentSpanContext
    let parent: string | undefined

    if (expected.parent !== undefined && parentContext?.traceId === span.spanContext().traceId) {
      parent = spans.find((candidate) => {
        const { traceId, spanId } = candidate.spanContext()
        return traceId === parentContext.traceId && spanId === parentContext.spanId
      })?.name
    }

    const actual = {
      status: span.status.code,
      parent,
      attributes: span.attributes,
      events: span.events,
    }

    const { events, ...fields } = expected
    const testers = [...this.customTesters, this.utils.iterableEquality, this.utils.subsetEquality]

    const fieldsMatch = this.equals(actual, fields, testers)
    const eventsMatch =
      events === undefined ||
      events.every((event) => {
        return span.events.some((captured) => {
          return this.equals(captured, event, testers)
        })
      })

    return {
      pass: fieldsMatch && eventsMatch,
      message: () => `Expected span '${name}' ${this.isNot ? "not " : ""}to match`,
      actual,
      expected,
    }
  },
}
