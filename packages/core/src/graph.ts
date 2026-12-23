export type Evidence = { text: string; source: string };

export type Formalization = {
  text: string;
  /** Whether the statement's author agreed that the formula says what they meant. */
  confirmed: boolean;
};

export type Verdict = 'accepted' | 'rejected';

export type Statement = {
  id: string;
  author: string;
  text: string;
  formula: Formalization | null;
  evidence: Evidence[];
  ruling: Verdict | null;
  retracted: boolean;
  /** The statement this one rewords. */
  reformulates: string | null;
  /** The statement that rewords this one and took its place. */
  reformulated_by: string | null;
};

export type Argument = {
  id: string;
  author: string;
  premises: string[];
  conclusion: string;
  retracted: boolean;
};

export type Attack = {
  id: string;
  author: string;
  /** The statement that, while accepted, defeats the target. */
  claim: string;
  /** A statement, an argument or another attack. */
  target: string;
  retracted: boolean;
};

export type Graph = {
  statements: Statement[];
  arguments: Argument[];
  attacks: Attack[];
};

export const emptyGraph = (): Graph => ({
  statements: [],
  arguments: [],
  attacks: [],
});

/**
 * Whether a statement's author gave reasons for it, which makes it a conclusion.
 * Someone else's reasons do not, or a bad argument would sink a rival's claim.
 */
export const isArgued = (graph: Graph, statement: Statement): boolean =>
  graph.arguments.some(
    (node) =>
      node.conclusion === statement.id && node.author === statement.author
  );
