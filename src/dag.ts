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
