import type { Discussion, Evaluation } from '@naturali/dialexis';

/** The debate as text, for the prompt of whoever acts next. */
export const view = (args: {
  topic: string;
  discussion: Discussion;
  evaluation: Evaluation;
}): string => {
  const { topic, discussion, evaluation } = args;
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
    ...section('Statements', statements),
    ...section('Arguments', reasons),
    ...section('Attacks', attacks),
    ...section('Questions', questions),
    turn.finished
      ? '\nThe debate is over.'
      : `\nMoves so far: ${events.length}. To act: ${turn.next.join(', ')}.`,
  ].join('\n');
};
