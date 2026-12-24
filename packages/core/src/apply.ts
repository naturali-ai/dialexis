import { MoveRefused } from './errors.js';
import {
  type Argument,
  type Attack,
  definitionOf,
  type Graph,
  isArgued,
  type Statement,
} from './graph.js';
import { formulasOf, type Move, type StatementInput } from './moves.js';

type Kind = 'statement' | 'argument' | 'attack';
type Node =
  | { kind: 'statement'; node: Statement }
  | { kind: 'argument'; node: Argument }
  | { kind: 'attack'; node: Attack };

const find = (graph: Graph, id: string): Node | undefined => {
  const statement = graph.statements.find((node) => node.id === id);
  if (statement) return { kind: 'statement', node: statement };
  const argument = graph.arguments.find((node) => node.id === id);
  if (argument) return { kind: 'argument', node: argument };
  const attack = graph.attacks.find((node) => node.id === id);
  if (attack) return { kind: 'attack', node: attack };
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

const requireOpen = (statement: Statement) => {
  if (statement.ruling) {
    throw new MoveRefused({
      code: 'STATEMENT_RULED',
      message: `"${statement.id}" was ruled ${statement.ruling} and is closed until it is ruled open.`,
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

type Step = { graph: Graph; created: string[] };

const addStatement = (args: {
  step: Step;
  author: string;
  input: { text: string; formula?: string | undefined };
  reformulates?: string;
  defines?: string | null;
}): Step & { id: string } => {
  const { step, author, input, reformulates = null, defines = null } = args;
  const alike = step.graph.statements.filter(
    (node) => (node.defines === null) === (defines === null)
  );
  const id = `${defines === null ? 's' : 'd'}${alike.length + 1}`;
  const statement: Statement = {
    id,
    author,
    text: input.text,
    // Whoever writes both the text and the formula is the author who confirms it.
    formula: input.formula ? { text: input.formula, confirmed: true } : null,
    defines,
    evidence: [],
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
}): Step & { id: string } => {
  const { step, author, input } = args;
  if ('ref' in input) {
    return { ...step, id: liveStatement(step.graph, input.ref).id };
  }
  return addStatement({ step, author, input });
};

/** Adds a claim with the argument that its premises make for it, if any. */
const addClaim = (args: {
  step: Step;
  author: string;
  claim: StatementInput;
  premises: StatementInput[] | undefined;
}): Step & { id: string } => {
  const { author, premises = [] } = args;
  const claim = resolve({ step: args.step, author, input: args.claim });
  if (premises.length === 0) return claim;

  requireOpen(liveStatement(claim.graph, claim.id));
  let step: Step = claim;
  const ids: string[] = [];
  for (const input of premises) {
    const premise = resolve({ step, author, input });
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
}): Step => {
  const { graph, author, target } = args;
  const step = addClaim({
    step: { graph, created: [] },
    author,
    claim: args.claim,
    premises: args.premises,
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
  };
};

const reformulate = (args: {
  graph: Graph;
  author: string;
  old: Statement;
  input: { text: string; formula?: string | undefined };
}): Step => {
  const { graph, author, old, input } = args;
  const added = addStatement({
    step: { graph, created: [] },
    author,
    input,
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
      statements: reworded.statements,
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

type NamesIn = (formula: string) => string[];

/** Refuses a change of meaning under the statements that use the name. */
const requireUnused = (args: {
  graph: Graph;
  definition: Statement;
  namesIn: NamesIn;
  /** Whose own statements do not count. */
  except?: string;
}) => {
  const { graph, definition, namesIn, except } = args;
  const { defines } = definition;
  if (defines === null) return;
  const user = graph.statements.find(
    (node) =>
      !node.retracted &&
      !node.reformulated_by &&
      node.author !== except &&
      node.formula &&
      namesIn(node.formula.text).includes(defines)
  );
  if (user) {
    throw new MoveRefused({
      code: 'DEFINITION_IN_USE',
      message: `"${user.id}", of "${user.author}", uses "${defines}" with this meaning. Define another name.`,
    });
  }
};

const requireNoFormula = (statement: Statement) => {
  if (statement.defines !== null) {
    throw new MoveRefused({
      code: 'NODE_KIND_WRONG',
      message: `"${statement.id}" is a definition, which takes no formula.`,
    });
  }
};

const addDefinitions = (args: {
  graph: Graph;
  author: string;
  move: Move;
  namesIn: NamesIn;
  requireDefinitions: boolean;
}): Step => {
  const { graph, author, move, namesIn, requireDefinitions } = args;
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
      defines: name,
    });
  }
  const missing = formulasOf(move)
    .flatMap(namesIn)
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
  namesIn: NamesIn;
}): Step => {
  const { graph, author, move, namesIn } = args;
  const unchanged = { graph, created: [] };

  switch (move.type) {
    case 'pass':
      return unchanged;

    case 'ask':
      live({
        graph,
        id: move.target,
        kinds: ['statement', 'argument', 'attack'],
      });
      return unchanged;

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
      });
      return { graph: next, created };
    }

    case 'attack': {
      const target = live({
        graph,
        id: move.target,
        kinds: ['statement', 'argument'],
      });
      if (target.kind === 'statement') requireOpen(target.node);
      return addAttack({ ...move, graph, author, premises: move.premises });
    }

    case 'defend':
      live({ graph, id: move.target, kinds: ['attack'] });
      return addAttack({ ...move, graph, author, premises: move.premises });

    case 'retract': {
      const target = live({
        graph,
        id: move.target,
        kinds: ['statement', 'argument', 'attack'],
      });
      requireAuthor(target.node, author);
      if (target.kind === 'statement') {
        requireUnused({ graph, definition: target.node, namesIn });
      }
      return { graph: retract(graph, move.target), created: [] };
    }

    case 'reformulate': {
      const old = liveStatement(graph, move.target);
      requireAuthor(old, author);
      requireOpen(old);
      if (move.statement.formula) requireNoFormula(old);
      requireUnused({ graph, definition: old, namesIn, except: author });
      return reformulate({ graph, author, old, input: move.statement });
    }

    case 'formalize': {
      const target = liveStatement(graph, move.target);
      requireNoFormula(target);
      requireOpen(target);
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

    case 'attach_evidence': {
      const target = liveStatement(graph, move.target);
      return {
        graph: patchStatement(graph, target.id, {
          evidence: [...target.evidence, move.evidence],
        }),
        created: [],
      };
    }

    case 'rule': {
      const target = liveStatement(graph, move.target);
      if (isArgued(graph, target)) {
        throw new MoveRefused({
          code: 'STATEMENT_ARGUED',
          message: `"${target.id}" is a conclusion: rule on its premises, and its status is computed.`,
        });
      }
      return {
        graph: patchStatement(graph, target.id, {
          ruling: move.verdict === 'open' ? null : move.verdict,
        }),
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
  namesIn: NamesIn;
  requireDefinitions: boolean;
}): Step => {
  const defined = addDefinitions(args);
  const { graph, created } = change({ ...args, graph: defined.graph });
  return { graph, created: [...defined.created, ...created] };
};
