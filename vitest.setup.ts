import { resultMatchers } from "@praha/byethrow-testing"
import type { ResultMatchers } from "@praha/byethrow-testing"
import { expect } from "vite-plus/test"

import { opentelemetryMatchers } from "./tests/matchers/opentelemetry.ts"

declare module "vite-plus/test" {
  interface Matchers<R, T> extends ResultMatchers<R, T> {}
}

expect.extend(resultMatchers)
expect.extend(opentelemetryMatchers)
