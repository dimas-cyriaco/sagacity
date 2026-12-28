type AdjacencyEntry<Node> = { node: Node; outgoingIds: string[] }

export class DAG<Node extends { id: string }> {
  private adjacencyList: Map<string, AdjacencyEntry<Node>>

  constructor() {
    this.adjacencyList = new Map<string, AdjacencyEntry<Node>>()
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
  public topologicalSort(): Node[] {
    let sorted: Node[] = []
    let visited = new Set<string>()
    let path = new Set<string>()

    this.adjacencyList.forEach((value) => {
      this.depthFirstSearch(value, sorted, visited, path)
    })

    return sorted.reverse()
  }

  private depthFirstSearch(
    current: AdjacencyEntry<Node>,
    sorted: Node[],
    visited: Set<string>,
    path: Set<string>,
  ): void {
    if (path.has(current.node.id)) {
      throw new Error("Cycle detected.")
    }

    if (visited.has(current.node.id)) {
      return
    }

    visited.add(current.node.id)
    path.add(current.node.id)

    current.outgoingIds.forEach((neighborId) => {
      const payload = this.adjacencyList.get(neighborId)
      if (!payload) {
        return
      }

      this.depthFirstSearch(payload, sorted, visited, path)
    })

    path.delete(current.node.id)
    sorted.push(current.node)
  }
}
