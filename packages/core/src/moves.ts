import * as z from 'zod';

const text = z.string().trim().min(1).max(4000);
const id = z.string().min(1).max(40);
const formula = z.string().trim().min(1).max(1000);

/** What each new name in the move's formulas means. */
const define = z
  .array(z.strictObject({ name: z.string().min(1).max(100), meaning: text }))
  .max(20)
  .optional();

const newStatement = z.strictObject({ text, formula: formula.optional() });

/** A statement already in the graph, by id, or a new one. */
const statement = z.union([z.strictObject({ ref: id }), newStatement]);
const premises = z.array(statement).min(1).max(20);

/** Every move a participant can propose. Ids name nodes of the graph. */
export const moveSchema = z.discriminatedUnion('type', [
  z
    .strictObject({
      type: z.literal('assert'),
      claim: statement,
      premises: premises.optional(),
      define,
    })
    .describe('State a claim, or give reasons for one.'),
  z
    .strictObject({
      type: z.literal('attack'),
      target: id,
      claim: statement,
      premises: premises.optional(),
      define,
    })
    .describe('Defeat a statement, or the step of an argument, with a claim.'),
  z
    .strictObject({
      type: z.literal('defend'),
      target: id,
      claim: statement,
      premises: premises.optional(),
      define,
    })
    .describe('Answer an attack with a claim of why it does not hold.'),
  z
    .strictObject({ type: z.literal('retract'), target: id })
    .describe('Take back a statement, argument or attack of your own.'),
  z
    .strictObject({
      type: z.literal('reformulate'),
      target: id,
      statement: newStatement,
      define,
    })
    .describe('Reword a statement of your own; the new one takes its place.'),
  z
    .strictObject({ type: z.literal('formalize'), target: id, formula, define })
    .describe('Translate a statement to a formula its author has to confirm.'),
  z
    .strictObject({ type: z.literal('confirm'), target: id })
    .describe('Confirm the formula of a statement of your own.'),
  z
    .strictObject({
      type: z.literal('attach_evidence'),
      target: id,
      evidence: z.strictObject({ text, source: text }),
    })
    .describe('Attach evidence, with its source, to a statement.'),
  z
    .strictObject({
      type: z.literal('rule'),
      target: id,
      verdict: z.enum(['accepted', 'rejected', 'open']),
    })
    .describe('Decide a premise, or open again one that was decided.'),
  z
    .strictObject({ type: z.literal('ask'), target: id, text })
    .describe('Ask about a node without changing the graph.'),
  z.strictObject({ type: z.literal('pass') }).describe('Give up the turn.'),
]);

export type Move = z.infer<typeof moveSchema>;
export type MoveType = Move['type'];
export type StatementInput = z.infer<typeof statement>;

export const formulasOf = (move: Move): string[] =>
  [
    'claim' in move ? move.claim : undefined,
    ...('premises' in move ? (move.premises ?? []) : []),
    'statement' in move ? move.statement : undefined,
    'formula' in move ? move : undefined,
  ].flatMap((item) =>
    item && 'formula' in item && item.formula ? [item.formula] : []
  );
