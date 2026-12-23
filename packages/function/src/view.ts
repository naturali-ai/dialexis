import type {
  Discussion,
  Evaluation,
  Pivot,
  Statement,
} from '@naturali/dialexis';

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

  const statements = graph.statements
    .filter((node) => !node.retracted && !node.reformulated_by)
    .map((node) => {
      const formula = node.formula ? ` {${node.formula.text}}` : '';
      const ruling = node.ruling ? `, ruled ${node.ruling}` : '';
      return `${node.id} [${evaluation.statements[node.id]}${ruling}] (${node.author}) ${node.text}${formula}`;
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
      ? [`(${participant}) on ${move.target}: ${move.text}`]
      : []
  );

  const section = (title: string, lines: string[]) =>
    lines.length > 0 ? [`\n${title}:`, ...lines] : [];
  return [
    `Topic: ${topic}`,
    ...(claim
      ? [
          `Thesis: ${claim.id} [${evaluation.statements[claim.id]}] ${claim.text}`,
        ]
      : []),
    ...section('Statements', statements),
    ...section('Arguments', reasons),
    ...section('Attacks', attacks),
    ...section('Questions', questions),
    ...section(
      'Premises that decide the thesis',
      pivots.map(
        (node) =>
          `${node.premise}: accepted, the thesis is ${node.accepted}; rejected, ${node.rejected}`
      )
    ),
    turn.finished
      ? '\nThe debate is over.'
      : `\nMoves so far: ${events.length}. To act: ${turn.next.join(', ')}.`,
  ].join('\n');
};
