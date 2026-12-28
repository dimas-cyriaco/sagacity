import { describe, expect, it } from "vite-plus/test"

import { DAG } from "./dag.ts"

describe("DAG", () => {
  it("dfs return number of paths between two nodes", async () => {
    // Arrange

    const dag = new DAG()

    dag.addEdge("A", "B")
    dag.addEdge("B", "C")
    dag.addEdge("B", "E")
    dag.addEdge("C", "E")
    dag.addEdge("E", "D")

    // Act

    const count = dag.dfs("A", "E", new Set<string>())

    // Assert

    expect(count).toEqual(2)
  })

  it("bfs return number of paths between two nodes", async () => {
    // Arrange

    const dag = new DAG()

    dag.addEdge("A", "B")
    dag.addEdge("B", "C")
    dag.addEdge("B", "E")
    dag.addEdge("C", "E")
    dag.addEdge("E", "D")

    // Act

    const count = dag.bfs("A", "E")

    // Assert

    expect(count).toEqual(2)
  })

  it("topologicalSort return nodes in topologial order", async () => {
    // Arrange

    const dag = new DAG()

    // A --> B --> C
    //       |     |
    //       |     v
    //       +---> E --> D

    dag.addEdge("B", "C")
    dag.addEdge("E", "D")
    dag.addEdge("B", "E")
    dag.addEdge("C", "E")
    dag.addEdge("A", "B")

    // Act

    const ordered = dag.topologicalSort()

    // Assert

    expect(ordered).toEqual(["A", "B", "C", "E", "D"])
  })
})
