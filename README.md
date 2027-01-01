# Sagacity

A TypeScript library for running **sagas** — multi-step workflows that roll
completed work back through compensating actions when a step fails.

## Development

- Install dependencies:

```bash
vp install
```

- Run the unit tests:

```bash
vp test
```

- Build the library:

```bash
vp pack
```

## Usage

```sh
npm install sagacity
# peer dependency — bring your own Redis client:
npm install redis
```

Requires Node ≥ 22 and TypeScript ≥ 5.4.

### Define a Saga

Each Step is its own value. `dependsOn` references the step **values**, which is
what makes `deps` typed.

```ts
import { defineStep, defineSaga } from "sagacity"

type OrderInput = { orderId: string }

export const reserveStock = defineStep({
  id: "reserveStock",
  dependsOn: [],
  execute: (input: OrderInput) => ({ reservationId: "…" }),
  compensate: (input: OrderInput, _deps, output) => {
    /* release output.reservationId */
  },
})

export const charge = defineStep({
  id: "charge",
  dependsOn: [reserveStock], // the value, not the string
  execute: (input: OrderInput, deps) => {
    deps.reserveStock.reservationId // ✅ typed from reserveStock's output
    return { chargeId: "…" }
  },
  compensate: (input, deps, output) => {
    /* refund output.chargeId */
  },
})

export const orderCheckout = defineSaga<OrderInput>({
  id: "order-checkout",
  steps: [reserveStock, charge],
})
```

### Run it

```ts
import { createSaga } from "sagacity"

const saga = createSaga({ connection: { url: "redis://localhost:6379" } })

// run - run the saga
const runId = await saga.runSaga(orderCheckout, { orderId: "o1" })

// observe — status read
const run = await saga.getRun(runId)
// { status: 'running', steps: [{ id: 'reserveStock', status: 'running' }, …] }
```

If a Step fails, every already-succeeded Step is compensated in reverse-finish
order and the Run ends `failed`.

### Testing without Redis

```ts
import { createSaga } from "sagacity"
import { InMemoryStateStore } from "sagacity/testing"
```

The in-memory fakes let you unit-test sagas with no external services.

## Planned

### Choreographed Saga

- Use **BullMQ** to queue saga runs for background workers. Within each run, steps can execute in parallel as soon as their dependencies succeed.

```ts
import { createSaga } from "sagacity"

const saga = createSaga({ connection: { url: "redis://localhost:6379" } })

// producer — enqueue and return immediately
const { runId } = await saga.startRun(orderCheckout, { orderId: "o1" })

// worker — its own process, bound to one Saga
const worker = saga.createWorker(orderCheckout, { concurrency: 10 })

// observe — status read
const run = await saga.getRun(runId)
// { status: 'running', steps: [{ id: 'reserveStock', status: 'succeeded' }, …] }
```

## License

MIT

[![brainmade.org](https://img.shields.io/badge/brainmade.org-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iNzkiIHZpZXdCb3g9IjAgMCA2NyA3OSIgZmlsbD0ibm9uZSI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTUyLjYxMiA3OC43ODJIMjMuMzNhMi41NTkgMi41NTkgMCAwIDEtMi41Ni0yLjU1OHYtNy42NzdoLTcuOTczYTIuNTYgMi41NiAwIDAgMS0yLjU2LTIuNTZWNTUuMzE1bC04LjgyLTQuMzk3YTIuNTU5IDIuNTU5IDAgMCAxLS45ODYtMy43MWw5LjgwNy0xNC43MTR2LTQuMzVDMTAuMjQgMTIuNTk5IDIyLjg0MyAwIDM4LjM4OCAwIDUzLjkzMiAwIDY2LjUzNCAxMi42IDY2LjUzOCAyOC4xNDNjLS42MzIgMjcuODI0LTEwLjc2IDIzLjUxNi0xMS4xOCAzNC4wNDVsLS4xODcgMTQuMDM1YTIuNTkgMi41OSAwIDAgMS0uNzUgMS44MSAyLjU1IDIuNTUgMCAwIDEtMS44MDkuNzVabS0yNi43MjMtNS4xMTdoMjQuMTY0bC4yODYtMTQuNTQyYy0uMjYzLTYuNjU2IDExLjcxNi04LjI0MyAxMS4wOC0zMC43MzQtLjM1OC0xMi43MTMtMTAuMzEzLTIzLjI3MS0yMy4wMzEtMjMuMjcxLTEyLjcxOCAwLTIzLjAyOSAxMC4zMDctMjMuMDMyIDIzLjAyNXY1LjExN2MwIC41MDYtLjE1IDEtLjQzIDEuNDJsLTguNjMgMTIuOTQxIDcuNjQ1IDMuODJhMi41NTkgMi41NTkgMCAwIDEgMS40MTUgMi4yOTF2OS42OTdoNy45NzRhMi41NTkgMi41NTkgMCAwIDEgMi41NiAyLjU1OXY3LjY3N1oiLz48cGF0aCBmaWxsPSIjZmZmIiBkPSJNNDAuMzcyIDU4LjIyMlYzOC45MzRjLjExOCAwIC4yMzcuMDE4LjM1NS4wMTggOS43NjktLjAxMiAxNy4wNS05LjAxMiAxNS4wMjItMTguNTY3YTIuMzY2IDIuMzY2IDAgMCAwLTEuODIxLTEuODIyYy04LjEwNi0xLjczLTE2LjEyMSAzLjI5Mi0xOC4wOTggMTEuMzQxLS4wMjQtLjAyNC0uMDQzLS4wNS0uMDY2LS4wNzNhMTUuMzIzIDE1LjMyMyAwIDAgMC0xNC4wNi00LjE3IDIuMzY1IDIuMzY1IDAgMCAwLTEuODIxIDEuODJjLTIuMDI4IDkuNTU1IDUuMjUyIDE4LjU1NCAxNS4wMiAxOC41NjguMjM2IDAgLjQ5Mi0uMDI4LjczOC0uMDR2MTIuMjEzaDQuNzMxWm0yLjgzOS0zMi4xNDNhMTAuNjQ2IDEwLjY0NiAwIDAgMSA4LjEyNC0zLjEwNmMuMzUgNi4zNC00Ljg4OCAxMS41NzctMTEuMjI4IDExLjIzYTEwLjU4IDEwLjU4IDAgMCAxIDMuMTA0LTguMTI0Wk0yNy40MDMgMzguMTkzYTEwLjYwNyAxMC42MDcgMCAwIDEtMy4xMTgtOC4xMjNjNi4zNDQtLjM1OCAxMS41ODcgNC44ODYgMTEuMjI4IDExLjIzLTMuMDIzLjE2OS01Ljk3My0uOTYxLTguMTEtMy4xMDdaIi8%2BPC9zdmc%2B)](https://brainmade.org/)
