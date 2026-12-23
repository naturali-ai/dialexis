import { type Graph, isArgued } from './graph.js';

/** `undecided` is what the graph does not settle, such as a mutual attack. */
export type Status = 'accepted' | 'rejected' | 'undecided';

export type ArgumentCheck = {
  /** Whether the premises give the conclusion; `unknown` when it cannot be told. */
  validity: 'valid' | 'invalid' | 'unknown';
  /** Why it is not valid, for a person to read. */
  reason: string | null;
  /** The truth values that make the premises true and the conclusion false. */
  counterexample: Record<string, boolean> | null;
};

export type Evaluation = {
  statements: Record<string, Status>;
  arguments: Record<string, ArgumentCheck & { status: Status }>;
  attacks: Record<string, Status>;
};

export type Evaluator = {
  /** Why a formula cannot be read, or `null` when it can. */
  checkFormula: (formula: string) => string | null;
  evaluate: (graph: Graph) => Evaluation;
};

const all = (statuses: Status[]): Status =>
  statuses.includes('rejected')
    ? 'rejected'
    : statuses.includes('undecided')
      ? 'undecided'
      : 'accepted';

const any = (statuses: Status[]): Status =>
  statuses.includes('accepted')
    ? 'accepted'
    : statuses.includes('undecided')
      ? 'undecided'
      : 'rejected';

const not = (status: Status): Status =>
  status === 'accepted'
    ? 'rejected'
    : status === 'rejected'
      ? 'accepted'
      : 'undecided';

const groupBy = <T>(items: T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
};

const OF_VALIDITY = {
  valid: 'accepted',
  invalid: 'rejected',
  unknown: 'undecided',
} as const;

/**
 * The grounded labelling of the graph: every node starts undecided and is
 * settled only by nodes already settled, so what depends on itself stays
 * undecided. Shared by evaluators, which differ in how they check an argument.
 */
export const label = (args: {
  graph: Graph;
  checks: Record<string, ArgumentCheck>;
}): Evaluation => {
  const { graph, checks } = args;
  const statuses = new Map<string, Status>();
  const of = (id: string): Status => statuses.get(id) ?? 'undecided';

  const attacksOn = groupBy(graph.attacks, (node) => node.target);
  const argumentsFor = groupBy(graph.arguments, (node) => node.conclusion);
  const unattacked = (id: string): Status[] =>
    (attacksOn.get(id) ?? []).map((attack) => not(of(attack.id)));

  const rules: [string, () => Status][] = [
    ...graph.attacks.map((node): [string, () => Status] => [
      node.id,
      () =>
        node.retracted
          ? 'rejected'
          : all([of(node.claim), ...unattacked(node.id)]),
    ]),
    ...graph.arguments.map((node): [string, () => Status] => [
      node.id,
      () =>
        node.retracted
          ? 'rejected'
          : all([
              OF_VALIDITY[checks[node.id]?.validity ?? 'unknown'],
              ...node.premises.map(of),
              ...unattacked(node.id),
            ]),
    ]),
    ...graph.statements.map((node): [string, () => Status] => [
      node.id,
      () => {
        if (node.retracted || node.reformulated_by) return 'rejected';
        if (node.ruling) return node.ruling;
        // A claim with no reasons stands until attacked. One its author ever
        // argued needs an argument that holds, a retracted one not counting.
        const support = argumentsFor.get(node.id) ?? [];
        return all([
          ...(isArgued(graph, node)
            ? [any(support.map((item) => of(item.id)))]
            : []),
          ...unattacked(node.id),
        ]);
      },
    ]),
  ];

  for (let changed = true; changed; ) {
    changed = false;
    for (const [id, rule] of rules) {
      if (of(id) !== 'undecided') continue;
      const status = rule();
      if (status !== 'undecided') {
        statuses.set(id, status);
        changed = true;
      }
    }
  }

  return {
    statements: Object.fromEntries(
      graph.statements.map((node) => [node.id, of(node.id)])
    ),
    arguments: Object.fromEntries(
      graph.arguments.map((node) => [
        node.id,
        {
          ...(checks[node.id] ?? {
            validity: 'unknown',
            reason: null,
            counterexample: null,
          }),
          status: of(node.id),
        },
      ])
    ),
    attacks: Object.fromEntries(
      graph.attacks.map((node) => [node.id, of(node.id)])
    ),
  };
};
