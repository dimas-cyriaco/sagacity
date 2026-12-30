import { describe, expect, it } from "vite-plus/test"

import { node } from "../tests/helpers.ts"
import { DAG } from "./dag.ts"

describe("DAG", () => {
  it("topologicalSort return nodes in topologial order", async () => {
    // Arrange

    const dag = new DAG()

    // A --> B --> C
    //       |     |
    //       |     v
    //       +---> E --> D

    dag.addEdge(node("B"), node("C"))
    dag.addEdge(node("E"), node("D"))
    dag.addEdge(node("B"), node("E"))
    dag.addEdge(node("C"), node("E"))
    dag.addEdge(node("A"), node("B"))

    // Act

    const result = dag.topologicalSort()

    // Assert

    expect(result).toBeSuccess((ordered) => {
      expect(ordered.map((n) => n.id)).toEqual(["A", "B", "C", "E", "D"])
    })
  })

  it("topologicalSort includes disconnected components and isolated nodes", () => {
    // Arrange

    const dag = new DAG()

    // A --> B    C --> D    E

    dag.addEdge(node("A"), node("B"))
    dag.addEdge(node("C"), node("D"))
    dag.addNode(node("E"))

    // Act

    const result = dag.topologicalSort()

    // Assert

    expect(result).toBeSuccess((ordered) => {
      const ids = ordered.map((n) => n.id)

      expect(ids).toHaveLength(5)
      expect(ids).toEqual(expect.arrayContaining(["A", "B", "C", "D", "E"]))
      expect(ids.indexOf("A")).toBeLessThan(ids.indexOf("B"))
      expect(ids.indexOf("C")).toBeLessThan(ids.indexOf("D"))
    })
  })

  it("topologicalSort returns failure when the graph contains a cycle", () => {
    // Arrange

    const node = (id: string) => ({ id })

    const dag = new DAG()

    // A --> B --> A

    dag.addEdge(node("A"), node("B"))
    dag.addEdge(node("B"), node("A"))

    // Act

    const result = dag.topologicalSort()

    // Assert

    expect(result).toBeFailure()
  })

  it("topologicalSort returns a failure when a node has an edge to itself", () => {
    // Arrange

    const dag = new DAG()

    // A --> A

    dag.addEdge(node("A"), node("A"))

    // Act

    const result = dag.topologicalSort()

    // Assert

    expect(result).toBeFailure()
  })
})
