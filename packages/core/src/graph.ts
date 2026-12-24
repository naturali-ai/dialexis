export type Evidence = {
  id: string;
  author: string;
  text: string;
  source: string;
  /** The question it answers, when it is what someone said in reply. */
  answers: string | null;
  /** The statements it is evidence for; none until someone uses an answer. */
  supports: string[];
  ruling: Verdict | null;
  retracted: boolean;
};

export type Formalization = {
  text: string;
  /** Whether the statement's author agreed that the formula says what they meant. */
  confirmed: boolean;
};

export type Burden = 'author' | 'opponent';

export type Verdict = 'accepted' | 'rejected';

export type Statement = {
  id: string;
  author: string;
  text: string;
  formula: Formalization | null;
  /** The name used in formulas whose meaning `text` gives, in a definition. */
  defines: string | null;
  /**
   * Where a law comes from; `null` on what is not a law. A law says what follows
   * from what, in general; a fact says what is the case.
   */
  law: string | null;
  /** Who denied it. A contested statement needs evidence, unless it is argued. */
  contested_by: string[];
  /** Who has to prove it once contested: its author, or whoever contests it. */
  burden: Burden;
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
  /** The statement that, while supported, defeats the target. */
  claim: string;
  /** A statement, an argument, an evidence or another attack. */
  target: string;
  retracted: boolean;
};

export type Question = {
  id: string;
  author: string;
  /** The participant who has to answer. */
  to: string;
  text: string;
  /** The node it is about, if any. */
  target: string | null;
  objection: { author: string; reason: string } | null;
  /** `accepted` lets the question through; `rejected` strikes it. */
  ruling: Verdict | null;
  /** The evidence that holds the answer. */
  answer: string | null;
  retracted: boolean;
};

export type Graph = {
  statements: Statement[];
  arguments: Argument[];
  attacks: Attack[];
  evidence: Evidence[];
  questions: Question[];
};

export const emptyGraph = (): Graph => ({
  statements: [],
  arguments: [],
  attacks: [],
  evidence: [],
  questions: [],
});

export const isPending = (question: Question): boolean =>
  !question.answer && !question.retracted && question.ruling !== 'rejected';

/** The question that holds the turn; there is one at a time. */
export const pendingQuestion = (graph: Graph): Question | undefined =>
  graph.questions.find(isPending);

/** Whether a pending question waits for a ruling, and not for its answer. */
export const awaitsRuling = (question: Question): boolean =>
  question.objection !== null && question.ruling === null;

/** The definition of a name that formulas are read with, if it has one. */
export const definitionOf = (
  graph: Graph,
  name: string
): Statement | undefined =>
  graph.statements.find(
    (node) => node.defines === name && !node.retracted && !node.reformulated_by
  );

/**
 * Whether a statement's author gave reasons for it, which makes it a conclusion.
 * Someone else's reasons do not, or a bad argument would sink a rival's claim.
 */
export const isArgued = (graph: Graph, statement: Statement): boolean =>
  graph.arguments.some(
    (node) =>
      node.conclusion === statement.id && node.author === statement.author
  );

/** Whether a statement stands only with evidence for it. */
export const owesProof = (statement: Statement): boolean =>
  statement.contested_by.length > 0 && statement.burden === 'author';

export const evidenceFor = (graph: Graph, statement: string): Evidence[] =>
  graph.evidence.filter((node) => node.supports.includes(statement));
