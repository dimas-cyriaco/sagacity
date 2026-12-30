import { Result } from "@praha/byethrow"
import { ErrorFactory } from "@praha/error-factory"

import { MissingDependencyError, type SagaDefinitionError } from "./errors.ts"
import type { Saga, Step, StepRef } from "./saga.ts"

type NodeId = string
type AdjacencyEntry<Node> = { node: Node; outgoingIds: NodeId[] }

class DAGCycleDetectedError extends ErrorFactory({
  name: "DAGCycleDetectedError",
  message: ({ path }) => `Cycle detected: ${path.join(", ")}`,
  fields: ErrorFactory.fields<{ path: string[] }>(),
}) {}

export class DAG<Node extends { id: NodeId }> {
  private adjacencyList: Map<NodeId, AdjacencyEntry<Node>>

  constructor() {
    this.adjacencyList = new Map()
  }

  /**
   * Registers a node by ID, keeping the first object registered for that ID.
   * A node's ID must not change after registration.
   */
  public addNode(node: Node) {
    if (!this.adjacencyList.has(node.id)) {
      this.adjacencyList.set(node.id, { node, outgoingIds: [] })
    }
  }

  /**
   * Adds an edge requiring `from` to appear before `to` in a topological sort.
   * Registers either endpoint if missing. Does not check for cycles.
   */
  public addEdge(from: Node, to: Node): void {
    this.addNode(from)
    this.addNode(to)

    this.adjacencyList.get(from.id)?.outgoingIds.push(to.id)
  }

  /**
   * Returns the original registered node objects in topological order.
   * Nodes with no directed path between them may appear in either order.
   *
   * @throws {Error} If the graph contains a cycle.
   */
  public topologicalSort(): Result.Result<Node[], DAGCycleDetectedError> {
    let sorted: Node[] = []
    let visited = new Set<NodeId>()
    let path = new Set<NodeId>()

    for (let [_, value] of this.adjacencyList) {
      const result = this.depthFirstSearch(value, sorted, visited, path)
      if (Result.isFailure(result)) {
        return result
      }
    }

    return Result.succeed(sorted.reverse())
  }

  private depthFirstSearch(
    current: AdjacencyEntry<Node>,
    sorted: Node[],
    visited: Set<NodeId>,
    path: Set<NodeId>,
  ): Result.Result<void, DAGCycleDetectedError> {
    if (path.has(current.node.id)) {
      return Result.fail(new DAGCycleDetectedError({ path: [...path, current.node.id] }))
    }

    if (visited.has(current.node.id)) {
      return Result.succeed()
    }

    visited.add(current.node.id)
    path.add(current.node.id)

    for (let neighborId of current.outgoingIds) {
      const neighborEntry = this.adjacencyList.get(neighborId)
      if (!neighborEntry) {
        continue
      }

      const result = this.depthFirstSearch(neighborEntry, sorted, visited, path)
      if (Result.isFailure(result)) {
        return result
      }
    }

    path.delete(current.node.id)
    sorted.push(current.node)

    return Result.succeed()
  }

  public static fromSaga<Input>(
    saga: Saga<Input>,
  ): Result.Result<DAG<Step<string, Input, unknown>>, SagaDefinitionError> {
    const dag = new DAG<Step<string, Input, unknown>>()

    type RunnableStep = Saga<Input>["steps"][number]

    const registered: ReadonlySet<StepRef> = new Set(saga.steps)
    const isRegistered = (step: StepRef): step is RunnableStep => registered.has(step)

    for (const step of saga.steps) {
      dag.addNode(step)

      for (const dependency of step.dependsOn) {
        if (!isRegistered(dependency)) {
          return Result.fail(
            new MissingDependencyError({ stepId: step.id, dependencyId: dependency.id }),
          )
        }

        dag.addEdge(dependency, step)
      }
    }

    return Result.succeed(dag)
  }
}
