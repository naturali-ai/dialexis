import {
  allowedMoves,
  type Discussion,
  evaluate,
  pivots,
  play,
  replay,
} from '@naturali/dialexis';
import * as z from 'zod';

import { domain, MODERATOR, participants } from './domain.js';
import { mainClaim } from './mainClaim.js';
import type { Debate, Store } from './store.js';
import { view } from './view.js';

const debate = z.string().min(1).max(200);

export const inputSchema = z.discriminatedUnion('action', [
  /**
   * Says who acts next, opening the debate when there is none. `seen` is the
   * number of moves when the last participant was called: if nothing was played
   * since, that participant passes, so that a debate never waits on a model.
   */
  z.object({
    action: z.literal('next'),
    debate,
    topic: z.string().trim().min(1).max(1000),
    seen: z.number().int().nullish(),
  }),
  z.object({
    action: z.literal('play'),
    debate,
    participant: z.string(),
    move: z.unknown(),
  }),
  z.object({ action: z.literal('read'), debate }),
]);

const ATTEMPTS = 5;

const load = (stored: Debate): Discussion =>
  replay({ domain, participants, events: stored.events });

const describe = (topic: string, discussion: Discussion) => {
  const evaluation = evaluate({ domain, discussion });
  const { graph, turn } = discussion;
  const claim = mainClaim(graph);
  const decisive =
    claim && !turn.finished
      ? pivots({ evaluator: domain.evaluator, graph, statement: claim.id })
      : [];
  return {
    moves: discussion.events.length,
    next: discussion.turn.next[0] ?? null,
    finished: discussion.turn.finished,
    statements: evaluation.statements,
    /** The debate's thesis and whether it stands. */
    claim: claim && {
      id: claim.id,
      text: claim.text,
      status: evaluation.statements[claim.id],
    },
    /** The premises where a ruling would change that. */
    pivots: decisive,
    view: view({ topic, discussion, evaluation, claim, pivots: decisive }),
  };
};

export const run = async (args: { store: Store; input: unknown }) => {
  const { store } = args;
  const input = inputSchema.parse(args.input);
  const id = input.debate;

  // A write that finds another version starts over from what is stored now.
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const stored = await store.read(id);

    if (input.action === 'next') {
      if (!stored) {
        const opened: Debate = { topic: input.topic, events: [] };
        await store.write({ id, debate: opened, version: null });
        return describe(opened.topic, load(opened));
      }
      const discussion = load(stored.debate);
      const silent =
        !discussion.turn.finished &&
        !discussion.turn.next.includes(MODERATOR) &&
        discussion.events.length === input.seen;
      if (!silent) return describe(stored.debate.topic, discussion);
    }

    if (!stored) throw new Error(`There is no debate "${id}".`);
    const { topic } = stored.debate;
    const discussion = load(stored.debate);
    if (input.action === 'read') return describe(topic, discussion);

    const result = play({
      domain,
      discussion,
      participant:
        input.action === 'play' ? input.participant : discussion.turn.next[0]!,
      move: input.action === 'play' ? input.move : { type: 'pass' },
      at: new Date().toISOString(),
    });
    if (!result.ok) {
      const known = participants.some(
        (item) => input.action === 'play' && item.id === input.participant
      );
      return {
        accepted: false as const,
        error: result.error,
        allowed_moves:
          known && input.action === 'play'
            ? allowedMoves({
                domain,
                discussion,
                participant: input.participant,
              })
            : [],
      };
    }
    const written = await store.write({
      id,
      debate: { topic, events: result.discussion.events },
      version: stored.version,
    });
    if (written) {
      return {
        accepted: true as const,
        created: result.event.created,
        ...describe(topic, result.discussion),
      };
    }
  }
  throw new Error(`Debate "${id}" kept changing. Try again.`);
};
