import type { Graph, Statement } from '@naturali/dialexis';

/** The thesis: the first statement of "pro", in its latest wording. */
export const mainClaim = (graph: Graph): Statement | null => {
  let claim = graph.statements.find(
    (node) => node.author === 'pro' && node.defines === null
  );
  while (claim?.reformulated_by) {
    const { reformulated_by } = claim;
    claim = graph.statements.find((node) => node.id === reformulated_by);
  }
  return claim ?? null;
};
