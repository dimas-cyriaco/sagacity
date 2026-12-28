type Payload<T> = { node: T; outgoing: string[] }

export class DAG<T extends { id: string }> {
  private adjacenceList: Map<string, Payload<T>>

  constructor() {
    this.adjacenceList = new Map<string, Payload<T>>()
  }

  public addNode(node: T) {
    if (!this.adjacenceList.has(node.id)) {
      this.adjacenceList.set(node.id, { node, outgoing: [] })
    }
  }

  public addEdge(from: T, to: T): void {
    this.addNode(from)
    this.addNode(to)

    this.adjacenceList.get(from.id)?.outgoing.push(to.id)
  }

  public topologicalSort(): T[] {
    let sorted: T[] = []
    let visited = new Set<string>()
    let path = new Set<string>()

    this.adjacenceList.forEach((value) => {
      this.depthFirstSearch(value, sorted, visited, path)
    })

    return sorted.reverse()
  }

  private depthFirstSearch(
    current: Payload<T>,
    sorted: T[],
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

    current.outgoing.forEach((neighborId) => {
      const payload = this.adjacenceList.get(neighborId)
      if (!payload) {
        return
      }

      this.depthFirstSearch(payload, sorted, visited, path)
    })

    path.delete(current.node.id)
    sorted.push(current.node)
  }
}
