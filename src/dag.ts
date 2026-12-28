export class DAG {
  private adjacenceList: Record<string, string[]>

  constructor() {
    this.adjacenceList = {}
  }

  public addNode(node: string) {
    if (!this.adjacenceList[node]) {
      this.adjacenceList[node] = []
    }
  }

  public addEdge(from: string, to: string): void {
    this.addNode(from)
    this.addNode(to)

    this.adjacenceList[from].push(to)
  }

  // Shortest path from start to target.
  public bfs(start: string, target: string): number {
    let length = 0

    const visited = new Set<string>()

    visited.add(start)

    const queue = []

    queue.push(start)

    while (queue.length > 0) {
      const currentLength = queue.length

      for (let i = currentLength; i > 0; i--) {
        const current = queue.pop()
        if (!current) {
          throw new Error("Boom")
        }

        if (current === target) {
          return length
        }

        this.adjacenceList[current].forEach((neighbor) => {
          if (!visited.has(neighbor)) {
            visited.add(neighbor)
            queue.push(neighbor)
          }
        })
      }

      length += 1
    }

    return length
  }

  public topologicalSort(): string[] {
    let sorted: string[] = []
    let visited = new Set<string>()

    Object.keys(this.adjacenceList).forEach((key) => {
      this.depthFirstSearch(key, sorted, visited)
    })

    return sorted.reverse()
  }

  private depthFirstSearch(current: string, sorted: string[], visited: Set<string>): void {
    if (visited.has(current)) {
      return
    }

    visited.add(current)

    this.adjacenceList[current].forEach((neighbor) => {
      this.depthFirstSearch(neighbor, sorted, visited)
    })

    sorted.push(current)
  }
}
