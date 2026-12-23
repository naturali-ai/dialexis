import type { Evaluator, Status } from './evaluation.js';
import { type Graph, isArgued, type Verdict } from './graph.js';

export type Pivot = {
  /** The premise that can be ruled on. */
  premise: string;
  /** What the statement becomes under each ruling on that premise alone. */
  accepted: Status;
  rejected: Status;
};

/**
 * The premises that decide a statement: those where accepting or rejecting that
 * one premise changes the statement's status. Ruled ones are settled, and left out.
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
  const under = (premise: string, ruling: Verdict) =>
    statusOf({
      ...graph,
      statements: graph.statements.map((node) =>
        node.id === premise ? { ...node, ruling } : node
      ),
    });
  return graph.statements
    .filter(
      (node) =>
        !node.retracted &&
        !node.reformulated_by &&
        !node.ruling &&
        !isArgued(graph, node)
    )
    .map((node) => ({
      premise: node.id,
      accepted: under(node.id, 'accepted'),
      rejected: under(node.id, 'rejected'),
    }))
    .filter((node) => node.accepted !== current || node.rejected !== current);
};
