import {
  definitionOf,
  evidenceFor,
  type Graph,
  isArgued,
  owesProof,
} from './graph.js';

/**
 * `unsupported` says that these arguments do not carry it, not that it is
 * false. `undecided` is what they do not settle, such as a mutual attack.
 */
export type Status = 'supported' | 'unsupported' | 'undecided';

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
  evidence: Record<string, Status>;
};

export type Evaluator = {
  /** Why a formula cannot be read, or `null` when it can. */
  checkFormula: (formula: string) => string | null;
  /** The names a formula uses; none when it cannot be read. */
  namesIn: (formula: string) => string[];
  /**
   * Whether a formula says what follows from what, as a law does, or what is
   * the case. `mixed` does both, and is refused.
   */
  formOf: (formula: string) => 'law' | 'fact' | 'mixed';
  evaluate: (graph: Graph) => Evaluation;
};

const all = (statuses: Status[]): Status =>
  statuses.includes('unsupported')
    ? 'unsupported'
    : statuses.includes('undecided')
      ? 'undecided'
      : 'supported';

const any = (statuses: Status[]): Status =>
  statuses.includes('supported')
    ? 'supported'
    : statuses.includes('undecided')
      ? 'undecided'
      : 'unsupported';

const not = (status: Status): Status =>
  status === 'supported'
    ? 'unsupported'
    : status === 'unsupported'
      ? 'supported'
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

const OF_RULING = { accepted: 'supported', rejected: 'unsupported' } as const;

const OF_VALIDITY = {
  valid: 'supported',
  invalid: 'unsupported',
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
  namesIn: Evaluator['namesIn'];
}): Evaluation => {
  const { graph, checks, namesIn } = args;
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
          ? 'unsupported'
          : all([of(node.claim), ...unattacked(node.id)]),
    ]),
    ...graph.evidence.map((node): [string, () => Status] => [
      node.id,
      () =>
        node.retracted
          ? 'unsupported'
          : node.ruling
            ? OF_RULING[node.ruling]
            : all(unattacked(node.id)),
    ]),
    ...graph.arguments.map((node): [string, () => Status] => [
      node.id,
      () =>
        node.retracted
          ? 'unsupported'
          : all([
              OF_VALIDITY[checks[node.id]?.validity ?? 'unknown'],
              ...node.premises.map(of),
              ...unattacked(node.id),
            ]),
    ]),
    ...graph.statements.map((node): [string, () => Status] => {
      // What is said with a name goes down with the definition of the name.
      const definitions = (node.formula ? namesIn(node.formula.text) : [])
        .map((name) => definitionOf(graph, name)?.id)
        .filter((id) => id !== undefined);
      return [
        node.id,
        () => {
          if (node.retracted || node.reformulated_by) return 'unsupported';
          if (node.ruling) return OF_RULING[node.ruling];
          // A claim with no reasons stands until attacked. One its author ever
          // argued needs an argument that holds, a retracted one not counting.
          const support = argumentsFor.get(node.id) ?? [];
          return all([
            ...(isArgued(graph, node)
              ? [any(support.map((item) => of(item.id)))]
              : owesProof(node)
                ? [any(evidenceFor(graph, node.id).map((item) => of(item.id)))]
                : []),
            ...definitions.map((id) => of(id)),
            ...unattacked(node.id),
          ]);
        },
      ];
    }),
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
    evidence: Object.fromEntries(
      graph.evidence.map((node) => [node.id, of(node.id)])
    ),
  };
};
