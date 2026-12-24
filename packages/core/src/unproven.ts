import type { Evaluation } from './evaluation.js';
import { evidenceFor, type Graph, isArgued } from './graph.js';

export type Unproven = {
  statement: string;
  /** Who has to bring evidence, or lose the point. */
  owed_by: string[];
};

/**
 * What was contested and is still to be proved. A statement whose opponent
 * bears the burden is listed until an attack on it backed by evidence stands.
 */
export const unproven = (args: {
  graph: Graph;
  evaluation: Evaluation;
}): Unproven[] => {
  const { graph, evaluation } = args;
  const proved = (id: string) =>
    evidenceFor(graph, id).some(
      (node) => evaluation.evidence[node.id] === 'supported'
    );
  return graph.statements
    .filter(
      (node) =>
        node.contested_by.length > 0 &&
        !node.ruling &&
        !node.retracted &&
        !node.reformulated_by &&
        !isArgued(graph, node)
    )
    .filter((node) =>
      node.burden === 'author'
        ? !proved(node.id)
        : !graph.attacks.some(
            (attack) =>
              attack.target === node.id &&
              evaluation.attacks[attack.id] === 'supported' &&
              proved(attack.claim)
          )
    )
    .map((node) => ({
      statement: node.id,
      owed_by: node.burden === 'author' ? [node.author] : node.contested_by,
    }));
};
