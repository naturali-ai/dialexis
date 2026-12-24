import type {
  Discussion,
  Evaluation,
  Pivot,
  Statement,
  Status,
} from '@naturali/dialexis';

const OUTCOME: Record<Status, string> = {
  supported: 'supported by these arguments',
  unsupported: 'not supported by these arguments',
  undecided: 'undecided',
};

/** The debate as text, for the prompt of whoever acts next. */
export const view = (args: {
  topic: string;
  discussion: Discussion;
  evaluation: Evaluation;
  claim: Statement | null;
  pivots: Pivot[];
}): string => {
  const { topic, discussion, evaluation, claim, pivots } = args;
  const { graph, events, turn } = discussion;

  const live = graph.statements.filter(
    (node) => !node.retracted && !node.reformulated_by
  );
  const wording = (node: Statement) => {
    const formula = node.formula ? ` {${node.formula.text}}` : '';
    const ruling = node.ruling ? `, ruled ${node.ruling}` : '';
    return `${node.id} [${evaluation.statements[node.id]}${ruling}] (${node.author}) ${node.text}${formula}`;
  };
  const facts = live
    .filter((node) => node.defines === null && node.law === null)
    .map(wording);
  const laws = live
    .filter((node) => node.law !== null)
    .map((node) => `${wording(node)}, from: ${node.law}`);
  const definitions = live
    .filter((node) => node.defines !== null)
    .map((node) => {
      const ruling = node.ruling ? `, ruled ${node.ruling}` : '';
      return `${node.id} [${evaluation.statements[node.id]}${ruling}] (${node.author}) ${node.defines}: ${node.text}`;
    });
  const reasons = graph.arguments
    .filter((node) => !node.retracted)
    .map((node) => {
      const result = evaluation.arguments[node.id];
      const reason = result?.reason ? `: ${result.reason}` : '';
      return `${node.id} [${result?.status}, ${result?.validity}${reason}] (${node.author}) ${node.premises.join(' + ')} => ${node.conclusion}`;
    });
  const attacks = graph.attacks
    .filter((node) => !node.retracted)
    .map(
      (node) =>
        `${node.id} [${evaluation.attacks[node.id]}] (${node.author}) ${node.claim} attacks ${node.target}`
    );
  const questions = events.flatMap(({ participant, move }) =>
    move.type === 'ask'
      ? [
          `(${participant})${move.target ? ` on ${move.target}` : ''}: ${move.text}`,
        ]
      : []
  );

  const section = (title: string, lines: string[]) =>
    lines.length > 0 ? [`\n${title}:`, ...lines] : [];
  return [
    `Topic: ${topic}`,
    ...(claim
      ? [
          `Thesis, ${OUTCOME[evaluation.statements[claim.id] ?? 'undecided']}: ${claim.id} ${claim.text}`,
        ]
      : []),
    ...section('Facts', facts),
    ...section('Laws', laws),
    ...section('Definitions', definitions),
    ...section('Arguments', reasons),
    ...section('Attacks', attacks),
    ...section('Questions', questions),
    ...section(
      'What decides the thesis',
      pivots.map(
        (node) =>
          `${node.node}: accepted, the thesis is ${node.accepted}; rejected, ${node.rejected}`
      )
    ),
    turn.finished
      ? '\nThe debate is over.'
      : `\nMoves so far: ${events.length}. To act: ${turn.next.join(', ')}.`,
  ].join('\n');
};
