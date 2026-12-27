# Sagaz

A TypeScript library for running **sagas** — multi-step workflows that roll
completed work back through compensating actions when a step fails — over
**Redis** with **BullMQ**. Orchestrated, durable, and parallel by default.

> **Status: 0.x, pre-release.** The API below is the decided design (see
> [`docs/`](./docs/plan.md)); the implementation is in progress. Expect
> breakage until 1.0.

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
npm install sagaz
# peer dependency — bring your own Redis client:
npm install redis
```

Requires Node ≥ 22 and TypeScript ≥ 5.4.

### Define a Saga

Each Step is its own value. `dependsOn` references the step **values**, which is
what makes `deps` typed and catches dependency cycles at compile time.

```ts
import { defineStep, defineSaga } from "sagaz";

type OrderInput = { orderId: string };

export const reserveStock = defineStep({
  id: "reserveStock",
  dependsOn: [],
  execute: (input: OrderInput) => ({ reservationId: "…" }),
  compensate: (input: OrderInput, _deps, output) => {
    /* release output.reservationId */
  },
});

export const charge = defineStep({
  id: "charge",
  dependsOn: [reserveStock], // the value, not the string
  execute: (input: OrderInput, deps) => {
    deps.reserveStock.reservationId; // ✅ typed from reserveStock's output
    return { chargeId: "…" };
  },
  compensate: (input, deps, output) => {
    /* refund output.chargeId */
  },
});

export const orderCheckout = defineSaga<OrderInput>({
  id: "order-checkout",
  steps: [reserveStock, charge],
});
```

### Run it

```ts
import { createSagaz } from "sagaz";

const sagaz = createSagaz({ connection: { url: "redis://localhost:6379" } });

// producer — enqueue and return immediately
const { runId } = await sagaz.startRun(orderCheckout, { orderId: "o1" });

// worker — its own process, bound to one Saga
const worker = sagaz.createWorker(orderCheckout, { concurrency: 10 });

// observe — status read
const run = await sagaz.getRun(runId);
// { status: 'running', steps: [{ id: 'reserveStock', status: 'succeeded' }, …] }
```

If a Step fails, every already-succeeded Step is compensated in reverse-finish
order and the Run ends `failed`. Steps run **continuously in parallel** — each
fires the moment its own dependencies finish.

### Testing without Redis

```ts
import { createSagaz } from "sagaz";
import { InMemoryTransport, InMemoryStateStore } from "sagaz/testing";
```

The in-memory fakes let you unit-test sagas with no external services.

## License

MIT

[![brainmade.org](https://img.shields.io/badge/brainmade.org-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxZW0iIGhlaWdodD0iNzkiIHZpZXdCb3g9IjAgMCA2NyA3OSIgZmlsbD0ibm9uZSI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTUyLjYxMiA3OC43ODJIMjMuMzNhMi41NTkgMi41NTkgMCAwIDEtMi41Ni0yLjU1OHYtNy42NzdoLTcuOTczYTIuNTYgMi41NiAwIDAgMS0yLjU2LTIuNTZWNTUuMzE1bC04LjgyLTQuMzk3YTIuNTU5IDIuNTU5IDAgMCAxLS45ODYtMy43MWw5LjgwNy0xNC43MTR2LTQuMzVDMTAuMjQgMTIuNTk5IDIyLjg0MyAwIDM4LjM4OCAwIDUzLjkzMiAwIDY2LjUzNCAxMi42IDY2LjUzOCAyOC4xNDNjLS42MzIgMjcuODI0LTEwLjc2IDIzLjUxNi0xMS4xOCAzNC4wNDVsLS4xODcgMTQuMDM1YTIuNTkgMi41OSAwIDAgMS0uNzUgMS44MSAyLjU1IDIuNTUgMCAwIDEtMS44MDkuNzVabS0yNi43MjMtNS4xMTdoMjQuMTY0bC4yODYtMTQuNTQyYy0uMjYzLTYuNjU2IDExLjcxNi04LjI0MyAxMS4wOC0zMC43MzQtLjM1OC0xMi43MTMtMTAuMzEzLTIzLjI3MS0yMy4wMzEtMjMuMjcxLTEyLjcxOCAwLTIzLjAyOSAxMC4zMDctMjMuMDMyIDIzLjAyNXY1LjExN2MwIC41MDYtLjE1IDEtLjQzIDEuNDJsLTguNjMgMTIuOTQxIDcuNjQ1IDMuODJhMi41NTkgMi41NTkgMCAwIDEgMS40MTUgMi4yOTF2OS42OTdoNy45NzRhMi41NTkgMi41NTkgMCAwIDEgMi41NiAyLjU1OXY3LjY3N1oiLz48cGF0aCBmaWxsPSIjZmZmIiBkPSJNNDAuMzcyIDU4LjIyMlYzOC45MzRjLjExOCAwIC4yMzcuMDE4LjM1NS4wMTggOS43NjktLjAxMiAxNy4wNS05LjAxMiAxNS4wMjItMTguNTY3YTIuMzY2IDIuMzY2IDAgMCAwLTEuODIxLTEuODIyYy04LjEwNi0xLjczLTE2LjEyMSAzLjI5Mi0xOC4wOTggMTEuMzQxLS4wMjQtLjAyNC0uMDQzLS4wNS0uMDY2LS4wNzNhMTUuMzIzIDE1LjMyMyAwIDAgMC0xNC4wNi00LjE3IDIuMzY1IDIuMzY1IDAgMCAwLTEuODIxIDEuODJjLTIuMDI4IDkuNTU1IDUuMjUyIDE4LjU1NCAxNS4wMiAxOC41NjguMjM2IDAgLjQ5Mi0uMDI4LjczOC0uMDR2MTIuMjEzaDQuNzMxWm0yLjgzOS0zMi4xNDNhMTAuNjQ2IDEwLjY0NiAwIDAgMSA4LjEyNC0zLjEwNmMuMzUgNi4zNC00Ljg4OCAxMS41NzctMTEuMjI4IDExLjIzYTEwLjU4IDEwLjU4IDAgMCAxIDMuMTA0LTguMTI0Wk0yNy40MDMgMzguMTkzYTEwLjYwNyAxMC42MDcgMCAwIDEtMy4xMTgtOC4xMjNjNi4zNDQtLjM1OCAxMS41ODcgNC44ODYgMTEuMjI4IDExLjIzLTMuMDIzLjE2OS01Ljk3My0uOTYxLTguMTEtMy4xMDdaIi8%2BPC9zdmc%2B)](https://brainmade.org/)
