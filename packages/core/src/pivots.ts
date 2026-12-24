import type { Evaluator, Status } from './evaluation.js';
import { type Graph, isArgued, type Verdict } from './graph.js';

export type Pivot = {
  /** The premise or evidence that can be ruled on. */
  node: string;
  /** What the statement becomes under each ruling on that premise alone. */
  accepted: Status;
  rejected: Status;
};

/**
 * What decides a statement: the premises and evidence where accepting or
 * rejecting that one changes the statement's status. Ruled ones are settled, and left out.
 */
export const pivots = (args: {
  evaluator: Evaluator;
  graph: Graph;
  statement: string;
}): Pivot[] => {
  const { evaluator, graph, statement } = args;
  const statusOf = (candidate: Graph): Status => {
    const status = evaluator.evaluate(candidate).statements[statement];
    if (!status) throw new Error(`There is no statement "${statement}".`);
    return status;
  };
  const current = statusOf(graph);
  const under = (id: string, ruling: Verdict) => {
    const settle = <T extends { id: string }>(nodes: T[]) =>
      nodes.map((node) => (node.id === id ? { ...node, ruling } : node));
    return statusOf({
      ...graph,
      statements: settle(graph.statements),
      evidence: settle(graph.evidence),
    });
  };
  const premises = graph.statements.filter(
    (node) => !node.reformulated_by && !isArgued(graph, node)
  );
  return [...premises, ...graph.evidence]
    .filter((node) => !node.retracted && !node.ruling)
    .map(({ id }) => ({
      node: id,
      accepted: under(id, 'accepted'),
      rejected: under(id, 'rejected'),
    }))
    .filter((node) => node.accepted !== current || node.rejected !== current);
};
