import { trace } from "@opentelemetry/api"
import { wrapTracer } from "@opentelemetry/api/experimental"

export const tracer = wrapTracer(trace.getTracer("sagacity"))
