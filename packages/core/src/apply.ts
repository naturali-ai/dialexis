import { MoveRefused } from './errors.js';
import type { Evaluator } from './evaluation.js';
import {
  type Argument,
  type Attack,
  definitionOf,
  type Evidence,
  type Graph,
  isArgued,
  isPending,
  type Question,
  type Statement,
  type Verdict,
} from './graph.js';
import { formulasOf, type Move, type StatementInput } from './moves.js';

type Kind = 'statement' | 'argument' | 'attack' | 'evidence' | 'question';
type Node =
  | { kind: 'statement'; node: Statement }
  | { kind: 'argument'; node: Argument }
  | { kind: 'attack'; node: Attack }
  | { kind: 'evidence'; node: Evidence }
  | { kind: 'question'; node: Question };

const find = (graph: Graph, id: string): Node | undefined => {
  const statement = graph.statements.find((node) => node.id === id);
  if (statement) return { kind: 'statement', node: statement };
  const argument = graph.arguments.find((node) => node.id === id);
  if (argument) return { kind: 'argument', node: argument };
  const attack = graph.attacks.find((node) => node.id === id);
  if (attack) return { kind: 'attack', node: attack };
  const evidence = graph.evidence.find((node) => node.id === id);
  if (evidence) return { kind: 'evidence', node: evidence };
  const question = graph.questions.find((node) => node.id === id);
  if (question) return { kind: 'question', node: question };
  return undefined;
};

const live = (args: { graph: Graph; id: string; kinds: Kind[] }): Node => {
  const { graph, id, kinds } = args;
  const found = find(graph, id);
  if (!found) {
    throw new MoveRefused({
      code: 'NODE_NOT_FOUND',
      message: `There is no node "${id}".`,
    });
  }
  if (!kinds.includes(found.kind)) {
    throw new MoveRefused({
      code: 'NODE_KIND_WRONG',
      message: `"${id}" is the id of: ${found.kind}. Expected: ${kinds.join(' or ')}.`,
    });
  }
  if (found.node.retracted) {
    throw new MoveRefused({
      code: 'NODE_RETIRED',
      message: `"${id}" was retracted.`,
    });
  }
  if (found.kind === 'statement' && found.node.reformulated_by) {
    throw new MoveRefused({
      code: 'NODE_RETIRED',
      message: `"${id}" was reworded as "${found.node.reformulated_by}".`,
    });
  }
  return found;
};

const liveStatement = (graph: Graph, id: string): Statement =>
  live({ graph, id, kinds: ['statement'] }).node as Statement;

const requireAuthor = (
  node: { id: string; author: string },
  author: string
) => {
  if (node.author !== author) {
    throw new MoveRefused({
      code: 'NOT_THE_AUTHOR',
      message: `Only "${node.author}", the author of "${node.id}", can do this.`,
    });
  }
};

const requireOpen = (node: Statement | Evidence) => {
  if (node.ruling) {
    throw new MoveRefused({
      code: 'STATEMENT_RULED',
      message: `"${node.id}" was ruled ${node.ruling} and is closed until it is ruled open.`,
    });
  }
};

const patchStatement = (
  graph: Graph,
  id: string,
  patch: Partial<Statement>
): Graph => ({
  ...graph,
  statements: graph.statements.map((node) =>
    node.id === id ? { ...node, ...patch } : node
  ),
});

/** What the core asks a formula, whatever the logic it is written in. */
type Logic = Pick<Evaluator, 'namesIn' | 'formOf'>;

type Step = { graph: Graph; created: string[] };

type Wording = {
  text: string;
  formula?: string | undefined;
  law?: string | undefined;
};

/** Keeps laws and facts apart, so that neither passes for the other. */
const requireForm = (args: {
  logic: Logic;
  law: string | null;
  formula: string | undefined;
}) => {
  const { logic, law, formula } = args;
  const form = formula === undefined ? 'fact' : logic.formOf(formula);
  if (form === 'mixed') {
    throw new MoveRefused({
      code: 'LAW_UNMARKED',
      message: `"${formula}" mixes a law with something else. State each law, such as "p -> q", on its own.`,
    });
  }
  if (law === null && form === 'law') {
    throw new MoveRefused({
      code: 'LAW_UNMARKED',
      message: `"${formula}" is a law, not a fact. State it with "law", saying where it comes from.`,
    });
  }
  if (law !== null && form !== 'law') {
    throw new MoveRefused({
      code: 'LAW_NOT_CONDITIONAL',
      message:
        'A law needs a formula that says what follows from what, such as "p -> q". For a fact, leave "law" out.',
    });
  }
};

const prefixOf = (node: Pick<Statement, 'law' | 'defines'>) =>
  node.defines !== null ? 'd' : node.law !== null ? 'l' : 's';

const addStatement = (args: {
  step: Step;
  author: string;
  input: Wording;
  logic: Logic;
  reformulates?: string;
  defines?: string | null;
}): Step & { id: string } => {
  const { step, author, input, logic } = args;
  const { reformulates = null, defines = null } = args;
  const law = input.law ?? null;
  requireForm({ logic, law, formula: input.formula });
  const prefix = prefixOf({ law, defines });
  const alike = step.graph.statements.filter(
    (node) => prefixOf(node) === prefix
  );
  const id = `${prefix}${alike.length + 1}`;
  const statement: Statement = {
    id,
    author,
    text: input.text,
    // Whoever writes both the text and the formula is the author who confirms it.
    formula: input.formula ? { text: input.formula, confirmed: true } : null,
    defines,
    law,
    contested_by: [],
    burden: 'author',
    ruling: null,
    retracted: false,
    reformulates,
    reformulated_by: null,
  };
  return {
    id,
    graph: {
      ...step.graph,
      statements: [...step.graph.statements, statement],
    },
    created: [...step.created, id],
  };
};

const resolve = (args: {
  step: Step;
  author: string;
  input: StatementInput;
  logic: Logic;
}): Step & { id: string } => {
  const { step, author, input, logic } = args;
  if ('ref' in input) {
    return { ...step, id: liveStatement(step.graph, input.ref).id };
  }
  return addStatement({ step, author, input, logic });
};

/** Adds a claim with the argument that its premises make for it, if any. */
const addClaim = (args: {
  step: Step;
  author: string;
  claim: StatementInput;
  premises: StatementInput[] | undefined;
  logic: Logic;
}): Step & { id: string } => {
  const { author, premises = [], logic } = args;
  const claim = resolve({ step: args.step, author, input: args.claim, logic });
  if (premises.length === 0) return claim;

  requireOpen(liveStatement(claim.graph, claim.id));
  let step: Step = claim;
  const ids: string[] = [];
  for (const input of premises) {
    const premise = resolve({ step, author, input, logic });
    if (premise.id === claim.id) {
      throw new MoveRefused({
        code: 'CIRCULAR',
        message: `"${claim.id}" cannot be a premise of itself.`,
      });
    }
    step = premise;
    ids.push(premise.id);
  }
  const argument: Argument = {
    id: `a${step.graph.arguments.length + 1}`,
    author,
    premises: [...new Set(ids)],
    conclusion: claim.id,
    retracted: false,
  };
  return {
    id: claim.id,
    graph: { ...step.graph, arguments: [...step.graph.arguments, argument] },
    created: [...step.created, argument.id],
  };
};

const addAttack = (args: {
  graph: Graph;
  author: string;
  target: string;
  claim: StatementInput;
  premises: StatementInput[] | undefined;
  logic: Logic;
}): Step => {
  const { graph, author, target, logic } = args;
  const step = addClaim({
    step: { graph, created: [] },
    author,
    claim: args.claim,
    premises: args.premises,
    logic,
  });
  if (step.id === target) {
    throw new MoveRefused({
      code: 'CIRCULAR',
      message: `"${target}" cannot attack itself.`,
    });
  }
  const attack: Attack = {
    id: `k${step.graph.attacks.length + 1}`,
    author,
    claim: step.id,
    target,
    retracted: false,
  };
  return {
    graph: { ...step.graph, attacks: [...step.graph.attacks, attack] },
    created: [...step.created, attack.id],
  };
};

const retract = (graph: Graph, id: string): Graph => {
  const mark = <T extends { id: string; retracted: boolean }>(nodes: T[]) =>
    nodes.map((node) => (node.id === id ? { ...node, retracted: true } : node));
  return {
    statements: mark(graph.statements),
    arguments: mark(graph.arguments),
    attacks: mark(graph.attacks),
    evidence: mark(graph.evidence),
    questions: mark(graph.questions),
  };
};

const reformulate = (args: {
  graph: Graph;
  author: string;
  old: Statement;
  input: Wording;
  logic: Logic;
}): Step => {
  const { graph, author, old, logic } = args;
  if (args.input.law !== undefined && old.law === null) {
    throw new MoveRefused({
      code: 'NODE_KIND_WRONG',
      message: `"${old.id}" is not a law: assert the law as a new statement.`,
    });
  }
  const input = { ...args.input, law: args.input.law ?? old.law ?? undefined };
  const added = addStatement({
    step: { graph, created: [] },
    author,
    input,
    logic,
    reformulates: old.id,
    defines: old.defines,
  });
  const swap = (id: string) => (id === old.id ? added.id : id);
  const reworded = patchStatement(added.graph, old.id, {
    reformulated_by: added.id,
  });
  return {
    created: added.created,
    graph: {
      ...reworded,
      arguments: reworded.arguments.map((node) => ({
        ...node,
        premises: node.premises.map(swap),
        conclusion: swap(node.conclusion),
      })),
      // An attack on the old words stays with them: it has to be made again.
      attacks: reworded.attacks.map((node) => ({
        ...node,
        claim: swap(node.claim),
      })),
    },
  };
};

/** Refuses a change of meaning under the statements that use the name. */
const requireUnused = (args: {
  graph: Graph;
  definition: Statement;
  logic: Logic;
  /** Whose own statements do not count. */
  except?: string;
}) => {
  const { graph, definition, logic, except } = args;
  const { defines } = definition;
  if (defines === null) return;
  const user = graph.statements.find(
    (node) =>
      !node.retracted &&
      !node.reformulated_by &&
      node.author !== except &&
      node.formula &&
      logic.namesIn(node.formula.text).includes(defines)
  );
  if (user) {
    throw new MoveRefused({
      code: 'DEFINITION_IN_USE',
      message: `"${user.id}", of "${user.author}", uses "${defines}" with this meaning. Define another name.`,
    });
  }
};

const refuseDefinition = (statement: Statement, instead: string) => {
  if (statement.defines !== null) {
    throw new MoveRefused({
      code: 'NODE_KIND_WRONG',
      message: `"${statement.id}" is a definition: ${instead}.`,
    });
  }
};

const NO_FORMULA = 'it takes no formula';

/** A fact that evidence can settle, and not a conclusion. */
const provable = (graph: Graph, id: string): Statement => {
  const statement = liveStatement(graph, id);
  refuseDefinition(statement, 'attack it instead');
  if (statement.law !== null) {
    throw new MoveRefused({
      code: 'NODE_KIND_WRONG',
      message: `"${id}" is a law, which nobody has to prove. Attack it with why it does not hold, or attack the argument that uses it with why it does not apply.`,
    });
  }
  requirePremise(graph, statement);
  return statement;
};

const requirePremise = (graph: Graph, statement: Statement) => {
  if (isArgued(graph, statement)) {
    throw new MoveRefused({
      code: 'STATEMENT_ARGUED',
      message: `"${statement.id}" is a conclusion: act on its premises, and its status is computed.`,
    });
  }
};

const contest = (args: {
  graph: Graph;
  author: string;
  targets: string[];
}): Graph =>
  [...new Set(args.targets)].reduce((graph, id) => {
    const target = provable(graph, id);
    requireOpen(target);
    if (target.author === args.author) {
      throw new MoveRefused({
        code: 'NOTHING_TO_DO',
        message: `"${id}" is yours: retract it instead.`,
      });
    }
    if (target.contested_by.includes(args.author)) {
      throw new MoveRefused({
        code: 'NOTHING_TO_DO',
        message: `You already contest "${id}".`,
      });
    }
    return patchStatement(graph, id, {
      contested_by: [...target.contested_by, args.author],
    });
  }, args.graph);

const attachEvidence = (args: {
  graph: Graph;
  author: string;
  targets: string[];
  evidence: { ref: string } | { text: string; source: string };
}): Step => {
  const { graph, author, evidence } = args;
  const targets = [...new Set(args.targets)];
  for (const id of targets) provable(graph, id);
  if ('ref' in evidence) {
    const { node } = live({ graph, id: evidence.ref, kinds: ['evidence'] });
    return {
      graph: {
        ...graph,
        evidence: graph.evidence.map((item) =>
          item.id === node.id
            ? {
                ...item,
                supports: [...new Set([...item.supports, ...targets])],
              }
            : item
        ),
      },
      created: [],
    };
  }
  const added: Evidence = {
    id: `e${graph.evidence.length + 1}`,
    author,
    ...evidence,
    answers: null,
    supports: targets,
    ruling: null,
    retracted: false,
  };
  return {
    graph: { ...graph, evidence: [...graph.evidence, added] },
    created: [added.id],
  };
};

const patchQuestion = (
  graph: Graph,
  id: string,
  patch: Partial<Question>
): Graph => ({
  ...graph,
  questions: graph.questions.map((node) =>
    node.id === id ? { ...node, ...patch } : node
  ),
});

const requirePending = (question: Question) => {
  if (!isPending(question)) {
    throw new MoveRefused({
      code: 'QUESTION_SETTLED',
      message: question.answer
        ? `"${question.id}" was answered in "${question.answer}".`
        : `"${question.id}" was struck.`,
    });
  }
};

const openQuestion = (graph: Graph, id: string): Question => {
  const question = live({ graph, id, kinds: ['question'] }).node as Question;
  requirePending(question);
  return question;
};

const addQuestion = (args: {
  graph: Graph;
  author: string;
  to: string;
  text: string;
  target?: string | undefined;
}): Step => {
  const { graph, author, to, text, target = null } = args;
  const question: Question = {
    id: `q${graph.questions.length + 1}`,
    author,
    to,
    text,
    target,
    objection: null,
    ruling: null,
    answer: null,
    retracted: false,
  };
  return {
    graph: { ...graph, questions: [...graph.questions, question] },
    created: [question.id],
  };
};

/** What someone answers is evidence, for whoever wants to use it. */
const answer = (args: {
  graph: Graph;
  author: string;
  id: string;
  text: string;
}): Step => {
  const { graph, author, id, text } = args;
  openQuestion(graph, id);
  const said: Evidence = {
    id: `e${graph.evidence.length + 1}`,
    author,
    text,
    source: author,
    answers: id,
    supports: [],
    ruling: null,
    retracted: false,
  };
  return {
    graph: patchQuestion(
      { ...graph, evidence: [...graph.evidence, said] },
      id,
      { answer: said.id }
    ),
    created: [said.id],
  };
};

const ruleQuestion = (
  graph: Graph,
  id: string,
  ruling: Verdict | null
): Graph => {
  const question = openQuestion(graph, id);
  if (ruling === question.ruling || ruling === null) {
    throw new MoveRefused({
      code: 'NOTHING_TO_DO',
      message: `Rule "${id}" accepted, to let it through, or rejected, to strike it.`,
    });
  }
  return patchQuestion(graph, id, { ruling });
};

const addDefinitions = (args: {
  graph: Graph;
  author: string;
  move: Move;
  logic: Logic;
  requireDefinitions: boolean;
}): Step => {
  const { graph, author, move, logic, requireDefinitions } = args;
  let step: Step = { graph, created: [] };
  for (const { name, meaning } of ('define' in move && move.define) || []) {
    const known = definitionOf(step.graph, name);
    if (known) {
      throw new MoveRefused({
        code: 'NAME_DEFINED',
        message: `"${known.id}" already defines "${name}" as: ${known.text} Use it with that meaning, or define another name.`,
      });
    }
    step = addStatement({
      step,
      author,
      input: { text: meaning },
      logic,
      defines: name,
    });
  }
  const missing = formulasOf(move)
    .flatMap(logic.namesIn)
    .filter((name) => !definitionOf(step.graph, name));
  if (requireDefinitions && missing.length > 0) {
    throw new MoveRefused({
      code: 'NAME_UNDEFINED',
      message: `Say in "define" what each of these means: ${[...new Set(missing)].join(', ')}.`,
    });
  }
  return step;
};

const change = (args: {
  graph: Graph;
  author: string;
  move: Move;
  logic: Logic;
}): Step => {
  const { graph, author, move, logic } = args;
  const unchanged = { graph, created: [] };

  switch (move.type) {
    case 'pass':
      return unchanged;

    case 'ask':
      if (move.target !== undefined) {
        live({
          graph,
          id: move.target,
          kinds: ['statement', 'argument', 'attack', 'evidence'],
        });
      }
      return move.to === undefined
        ? unchanged
        : addQuestion({ ...move, to: move.to, graph, author });

    case 'answer':
      return answer({ graph, author, id: move.target, text: move.text });

    case 'object': {
      const question = openQuestion(graph, move.target);
      if (question.author === author) {
        throw new MoveRefused({
          code: 'NOTHING_TO_DO',
          message: `"${question.id}" is yours: retract it instead.`,
        });
      }
      if (question.objection || question.ruling) {
        throw new MoveRefused({
          code: 'NOTHING_TO_DO',
          message: `"${question.id}" was already objected to or let through.`,
        });
      }
      return {
        graph: patchQuestion(graph, question.id, {
          objection: { author, reason: move.reason },
        }),
        created: [],
      };
    }

    case 'assert': {
      if ('ref' in move.claim && !move.premises) {
        throw new MoveRefused({
          code: 'NOTHING_TO_DO',
          message: 'Give premises for a statement that already exists.',
        });
      }
      const { graph: next, created } = addClaim({
        step: unchanged,
        author,
        claim: move.claim,
        premises: move.premises,
        logic,
      });
      return { graph: next, created };
    }

    case 'attack': {
      const target = live({
        graph,
        id: move.target,
        kinds: ['statement', 'argument', 'evidence'],
      });
      if (target.kind === 'statement' || target.kind === 'evidence') {
        requireOpen(target.node);
      }
      return addAttack({
        ...move,
        graph,
        author,
        premises: move.premises,
        logic,
      });
    }

    case 'defend':
      live({ graph, id: move.target, kinds: ['attack'] });
      return addAttack({
        ...move,
        graph,
        author,
        premises: move.premises,
        logic,
      });

    case 'retract': {
      const target = live({
        graph,
        id: move.target,
        kinds: ['statement', 'argument', 'attack', 'evidence', 'question'],
      });
      requireAuthor(target.node, author);
      if (target.kind === 'question') requirePending(target.node);
      if (target.kind === 'statement') {
        requireUnused({ graph, definition: target.node, logic });
      }
      return { graph: retract(graph, move.target), created: [] };
    }

    case 'reformulate': {
      const old = liveStatement(graph, move.target);
      requireAuthor(old, author);
      requireOpen(old);
      if (move.statement.formula) refuseDefinition(old, NO_FORMULA);
      requireUnused({ graph, definition: old, logic, except: author });
      return reformulate({ graph, author, old, input: move.statement, logic });
    }

    case 'formalize': {
      const target = liveStatement(graph, move.target);
      refuseDefinition(target, NO_FORMULA);
      requireOpen(target);
      requireForm({ logic, law: target.law, formula: move.formula });
      if (target.formula?.confirmed && target.author !== author) {
        throw new MoveRefused({
          code: 'NOTHING_TO_DO',
          message: `The author of "${target.id}" already confirmed its formula.`,
        });
      }
      return {
        graph: patchStatement(graph, target.id, {
          formula: { text: move.formula, confirmed: target.author === author },
        }),
        created: [],
      };
    }

    case 'confirm': {
      const target = liveStatement(graph, move.target);
      requireAuthor(target, author);
      if (!target.formula || target.formula.confirmed) {
        throw new MoveRefused({
          code: 'NOTHING_TO_DO',
          message: `"${target.id}" has no formula waiting for confirmation.`,
        });
      }
      return {
        graph: patchStatement(graph, target.id, {
          formula: { ...target.formula, confirmed: true },
        }),
        created: [],
      };
    }

    case 'contest':
      return {
        graph: contest({ graph, author, targets: move.targets }),
        created: [],
      };

    case 'attach_evidence':
      return attachEvidence({ ...move, graph, author });

    case 'assign_burden': {
      const target = provable(graph, move.target);
      requireOpen(target);
      return {
        graph: patchStatement(graph, target.id, { burden: move.burden }),
        created: [],
      };
    }

    case 'rule': {
      const target = live({
        graph,
        id: move.target,
        kinds: ['statement', 'evidence', 'question'],
      });
      const ruling = move.verdict === 'open' ? null : move.verdict;
      if (target.kind === 'question') {
        return { graph: ruleQuestion(graph, move.target, ruling), created: [] };
      }
      if (target.kind === 'evidence') {
        return {
          graph: {
            ...graph,
            evidence: graph.evidence.map((node) =>
              node.id === move.target ? { ...node, ruling } : node
            ),
          },
          created: [],
        };
      }
      requirePremise(graph, target.node as Statement);
      return {
        graph: patchStatement(graph, move.target, { ruling }),
        created: [],
      };
    }
  }
};

/** The graph after a move, or `MoveRefused`. Never changes the graph it gets. */
export const applyMove = (args: {
  graph: Graph;
  author: string;
  move: Move;
  logic: Logic;
  requireDefinitions: boolean;
}): Step => {
  const defined = addDefinitions(args);
  const { graph, created } = change({ ...args, graph: defined.graph });
  return { graph, created: [...defined.created, ...created] };
};
