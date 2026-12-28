import { describe, expect, it } from "vite-plus/test"

import { DAG } from "./dag.ts"

describe("DAG", () => {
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
