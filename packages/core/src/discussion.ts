import * as z from 'zod';

import { applyMove } from './apply.js';
import { type MoveError, MoveRefused } from './errors.js';
import type { Evaluation, Evaluator } from './evaluation.js';
import {
  awaitsRuling,
  emptyGraph,
  type Graph,
  pendingQuestion,
} from './graph.js';
import { formulasOf, type Move, moveSchema, type MoveType } from './moves.js';
import type { Participant, Protocol, Turn } from './protocol.js';

export type Role = {
  /** The moves that spend the role's turn. Passing is always one of them. */
  moves: MoveType[];
  /** Moves of a phase, by its name, in place of `moves`. */
  phases?: Record<string, MoveType[]>;
  /** Moves the role may make at any time, which spend no turn. */
  anytime?: MoveType[];
  /** How many moves each participant may make, passes and answers aside. */
  max_moves?: number;
};

/** What an application configures. The core knows nothing else about it. */
export type Domain = {
  roles: Record<string, Role>;
  protocol: Protocol;
  evaluator: Evaluator;
  /** Refuses a formula that uses a name nobody defined. */
  require_definitions?: boolean;
};

export type DiscussionEvent = {
  seq: number;
  participant: string;
  role: string;
  phase: string | null;
  move: Move;
  /** The ids of the nodes the move added to the graph. */
  created: string[];
  /** When it was made, as the caller says; the core reads no clock. */
  at: string | null;
};

/** Plain JSON: `participants` and `events` are enough to rebuild the rest. */
export type Discussion = {
  participants: Participant[];
  events: DiscussionEvent[];
  graph: Graph;
  /** While a question is pending, `next` is whoever has to settle it. */
  turn: Turn;
  /** The turn to go back to once the pending question is settled. */
  paused: Turn | null;
};

export type PlayResult =
  | {
      ok: true;
      discussion: Discussion;
      event: DiscussionEvent;
      evaluation: Evaluation;
    }
  | { ok: false; error: MoveError };

const lookup = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** Opens a discussion. Throws when the participants do not fit the domain. */
export const start = (args: {
  domain: Domain;
  participants: Participant[];
}): Discussion => {
  const { domain, participants } = args;
  const ids = new Set<string>();
  for (const { id, role } of participants) {
    if (ids.has(id)) throw new Error(`Participant "${id}" is repeated.`);
    ids.add(id);
    if (!lookup(domain.roles, role)) {
      throw new Error(`"${id}" has the role "${role}", which does not exist.`);
    }
  }
  return {
    participants,
    events: [],
    graph: emptyGraph(),
    turn: domain.protocol.start({ participants }),
    paused: null,
  };
};

type Permission = { turn: MoveType[]; anytime: MoveType[]; limited: boolean };

/** Played only on a pending question. */
const ON_QUESTION: MoveType[] = ['answer', 'object'];

/** The moves of a participant's role in the current phase. */
const movesOf = (args: {
  domain: Domain;
  turn: Turn;
  participant: Participant;
}): { turn: MoveType[]; anytime: MoveType[] } => {
  const { domain, turn, participant } = args;
  const role = lookup(domain.roles, participant.role)!;
  const phase =
    turn.phase === null ? undefined : lookup(role.phases ?? {}, turn.phase);
  return { turn: phase ?? role.moves, anytime: role.anytime ?? [] };
};

const canPlay = (
  args: Parameters<typeof movesOf>[0] & { type: MoveType }
): boolean => {
  const { turn, anytime } = movesOf(args);
  return [...turn, ...anytime].includes(args.type);
};

const rulers = (domain: Domain, discussion: Discussion): string[] =>
  discussion.participants
    .filter((participant) =>
      canPlay({ domain, turn: discussion.turn, participant, type: 'rule' })
    )
    .map((participant) => participant.id);

const permission = (args: {
  domain: Domain;
  discussion: Discussion;
  participant: Participant;
}): Permission => {
  const { domain, discussion, participant } = args;
  const { turn, events } = discussion;
  const { max_moves } = lookup(domain.roles, participant.role)!;
  const made = events.filter(
    (event) =>
      event.participant === participant.id &&
      event.move.type !== 'pass' &&
      event.move.type !== 'answer'
  ).length;
  const moves = movesOf({ domain, turn, participant });
  const limited = max_moves !== undefined && made >= max_moves;
  const question = pendingQuestion(discussion.graph);
  if (question && turn.next.includes(participant.id)) {
    const owed = awaitsRuling(question) ? 'rule' : 'answer';
    return {
      turn: [owed],
      anytime: limited
        ? []
        : moves.anytime.filter(
            (type) => type !== 'pass' && type !== 'ask' && type !== 'answer'
          ),
      limited: false,
    };
  }
  const objectable =
    question &&
    !question.objection &&
    !question.ruling &&
    question.author !== participant.id;
  const offered = (type: MoveType) =>
    question
      ? type !== 'answer' &&
        type !== 'ask' &&
        (type !== 'object' || objectable === true)
      : !ON_QUESTION.includes(type);
  return {
    turn: [...new Set<MoveType>([...moves.turn.filter(offered), 'pass'])],
    anytime: moves.anytime.filter((type) => type !== 'pass' && offered(type)),
    limited,
  };
};

const findParticipant = (discussion: Discussion, id: string): Participant => {
  const participant = discussion.participants.find((item) => item.id === id);
  if (!participant) {
    throw new MoveRefused({
      code: 'PARTICIPANT_UNKNOWN',
      message: `"${id}" does not take part in this discussion.`,
    });
  }
  return participant;
};

/** The moves a participant can make now, such as to offer an LLM only those. */
export const allowedMoves = (args: {
  domain: Domain;
  discussion: Discussion;
  participant: string;
}): MoveType[] => {
  const { domain, discussion } = args;
  if (discussion.turn.finished) return [];
  const participant = findParticipant(discussion, args.participant);
  const { turn, anytime, limited } = permission({
    domain,
    discussion,
    participant,
  });
  const acts = discussion.turn.next.includes(participant.id);
  const types = new Set([...(acts ? turn : []), ...anytime]);
  return [...types].filter((type) => !limited || type === 'pass');
};

const parseMove = (domain: Domain, input: unknown): Move => {
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) {
    throw new MoveRefused({
      code: 'MOVE_INVALID',
      message: z.prettifyError(parsed.error),
    });
  }
  const move = parsed.data;
  const names = 'define' in move ? (move.define ?? []) : [];
  for (const { name } of names) {
    if (domain.evaluator.namesIn(name).join() !== name) {
      throw new MoveRefused({
        code: 'FORMULA_INVALID',
        message: `"${name}" is not a name that formulas can use.`,
      });
    }
  }
  for (const formula of formulasOf(move)) {
    const problem = domain.evaluator.checkFormula(formula);
    if (problem) {
      throw new MoveRefused({
        code: 'FORMULA_INVALID',
        message: `"${formula}": ${problem}`,
      });
    }
  }
  return move;
};

/** Whether the move spends the turn, or `MoveRefused`. */
const authorize = (args: {
  domain: Domain;
  discussion: Discussion;
  participant: Participant;
  type: MoveType;
}): boolean => {
  const { domain, discussion, participant, type } = args;
  const question = pendingQuestion(discussion.graph);
  if (question && type === 'ask') {
    throw new MoveRefused({
      code: 'QUESTION_PENDING',
      message: `"${question.id}" waits for: ${discussion.turn.next.join(', ')}.`,
    });
  }
  const allowed = permission({ domain, discussion, participant });
  const anytime = allowed.anytime.includes(type);
  if (!anytime && !allowed.turn.includes(type)) {
    throw new MoveRefused({
      code: 'MOVE_NOT_ALLOWED',
      message: `A "${participant.role}" cannot ${type} now. It can: ${[
        ...new Set([...allowed.turn, ...allowed.anytime]),
      ].join(', ')}.`,
    });
  }
  if (!anytime && !discussion.turn.next.includes(participant.id)) {
    throw new MoveRefused({
      code: 'NOT_YOUR_TURN',
      message: `It is the turn of: ${discussion.turn.next.join(', ')}.`,
    });
  }
  if (allowed.limited && type !== 'pass') {
    throw new MoveRefused({
      code: 'MOVE_LIMIT_REACHED',
      message: `"${participant.id}" has no moves left and can only pass.`,
    });
  }
  return !anytime;
};

/** Refuses what would leave the discussion waiting for someone who cannot act. */
const requireSettler = (args: {
  domain: Domain;
  discussion: Discussion;
  participant: Participant;
  move: Move;
}) => {
  const { domain, discussion, participant, move } = args;
  if (move.type === 'object' && rulers(domain, discussion).length === 0) {
    throw new MoveRefused({
      code: 'MOVE_NOT_ALLOWED',
      message: 'Nobody can rule on an objection now.',
    });
  }
  if (move.type !== 'ask' || move.to === undefined) return;
  const to = findParticipant(discussion, move.to);
  if (
    to.id === participant.id ||
    !canPlay({
      domain,
      turn: discussion.turn,
      participant: to,
      type: 'answer',
    })
  ) {
    throw new MoveRefused({
      code: 'MOVE_NOT_ALLOWED',
      message: `"${to.id}" cannot answer this question.`,
    });
  }
};

/** Whether the turn goes on after a move made in it. */
const endsTurn = (discussion: Discussion, move: Move): boolean =>
  !pendingQuestion(discussion.graph) &&
  !(move.type === 'ask' && move.to !== undefined);

type Proposal = {
  domain: Domain;
  discussion: Discussion;
  /** Who makes the move. The caller vouches for it. */
  participant: string;
  /** Checked here, so what an LLM wrote can be passed as is. */
  move: unknown;
  at?: string | null;
};

const step = (args: Proposal) => {
  const { domain, discussion, at = null } = args;
  if (discussion.turn.finished) {
    throw new MoveRefused({
      code: 'DISCUSSION_FINISHED',
      message: 'The discussion is over.',
    });
  }
  const participant = findParticipant(discussion, args.participant);
  const move = parseMove(domain, args.move);
  const spendsTurn = authorize({
    domain,
    discussion,
    participant,
    type: move.type,
  });
  requireSettler({ domain, discussion, participant, move });
  const { graph, created } = applyMove({
    graph: discussion.graph,
    author: participant.id,
    move,
    namesIn: domain.evaluator.namesIn,
    requireDefinitions: domain.require_definitions ?? false,
  });
  const event: DiscussionEvent = {
    seq: discussion.events.length + 1,
    participant: participant.id,
    role: participant.role,
    phase: discussion.turn.phase,
    move,
    created,
    at,
  };
  const next: Discussion = {
    participants: discussion.participants,
    events: [...discussion.events, event],
    graph,
    turn:
      spendsTurn && endsTurn(discussion, move)
        ? domain.protocol.advance({
            participants: discussion.participants,
            turn: discussion.turn,
            move: move.type,
          })
        : (discussion.paused ?? discussion.turn),
    paused: null,
  };
  const question = pendingQuestion(graph);
  if (!question) return { discussion: next, event };
  const settlers = awaitsRuling(question)
    ? rulers(domain, discussion)
    : [question.to];
  return {
    discussion: {
      ...next,
      turn: { ...next.turn, next: settlers },
      paused: next.turn,
    },
    event,
  };
};

/**
 * Plays one move: checks it, records it, updates the graph, computes every
 * status and says who acts next. A refused move changes nothing.
 */
export const play = (args: Proposal): PlayResult => {
  try {
    const { discussion, event } = step(args);
    return {
      ok: true,
      discussion,
      event,
      evaluation: evaluate({ domain: args.domain, discussion }),
    };
  } catch (error) {
    if (error instanceof MoveRefused) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    throw error;
  }
};

export const evaluate = (args: {
  domain: Domain;
  discussion: Discussion;
}): Evaluation => args.domain.evaluator.evaluate(args.discussion.graph);

/**
 * Rebuilds a discussion from its events; give it the first ones to go back to
 * a point. Throws when an event does not play as it was recorded.
 */
export const replay = (args: {
  domain: Domain;
  participants: Participant[];
  events: DiscussionEvent[];
}): Discussion => {
  const { domain, participants, events } = args;
  let discussion = start({ domain, participants });
  for (const recorded of events) {
    const { discussion: next, event } = step({
      ...recorded,
      domain,
      discussion,
    });
    if (
      event.seq !== recorded.seq ||
      event.role !== recorded.role ||
      event.phase !== recorded.phase ||
      event.created.join() !== recorded.created.join()
    ) {
      throw new Error(`Event ${recorded.seq} does not play as recorded.`);
    }
    discussion = next;
  }
  return discussion;
};
