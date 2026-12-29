import { resultMatchers } from "@praha/byethrow-testing"
import type { ResultMatchers } from "@praha/byethrow-testing"
import { expect } from "vite-plus/test"

declare module "vite-plus/test" {
  interface Matchers<R, T> extends ResultMatchers<R, T> {}
}

expect.extend(resultMatchers)
