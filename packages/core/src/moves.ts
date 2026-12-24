import * as z from 'zod';

const text = z.string().trim().min(1).max(4000);
const id = z.string().min(1).max(40);
const targets = z.array(id).min(1).max(50);
const formula = z.string().trim().min(1).max(1000);

/** What each new name in the move's formulas means. */
const define = z
  .array(z.strictObject({ name: z.string().min(1).max(100), meaning: text }))
  .max(20)
  .optional();

const newStatement = z.strictObject({
  text,
  formula: formula.optional(),
  law: text
    .optional()
    .describe(
      'Only on a law, such as "p -> q": where it comes from. A fact has none.'
    ),
});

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
    .describe('Defeat a statement, an evidence or an argument with a claim.'),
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
    .describe('Take back a node of your own.'),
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
      type: z.literal('contest'),
      targets,
    })
    .describe(
      'Deny statements without a claim: whoever has to prove them must.'
    ),
  z
    .strictObject({
      type: z.literal('attach_evidence'),
      targets,
      evidence: z.union([
        z.strictObject({ ref: id }),
        z.strictObject({ text, source: text }),
      ]),
    })
    .describe('Give evidence, with its source, for statements.'),
  z
    .strictObject({
      type: z.literal('assign_burden'),
      target: id,
      burden: z.enum(['author', 'opponent']),
    })
    .describe('Decide who has to prove a statement once it is contested.'),
  z
    .strictObject({
      type: z.literal('rule'),
      target: id,
      verdict: z.enum(['accepted', 'rejected', 'open']),
    })
    .describe(
      'Decide a premise or an evidence, or open it again; let a question through, or strike it.'
    ),
  z
    .strictObject({
      type: z.literal('ask'),
      text,
      to: id.optional(),
      target: id.optional(),
    })
    .describe(
      'Ask something, about a node if `target` names one. A participant named in `to` has to answer before the turn goes on.'
    ),
  z
    .strictObject({ type: z.literal('answer'), target: id, text })
    .describe(
      'Answer a question put to you, even if only to say "I don\'t know".'
    ),
  z
    .strictObject({ type: z.literal('object'), target: id, reason: text })
    .describe('Object to a question before it is answered.'),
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
