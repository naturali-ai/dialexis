import type { MoveType } from './moves.js';

export type Participant = { id: string; role: string };

/** Who acts next. Plain JSON, so that a discussion can be stored. */
export type Turn = {
  phase: string | null;
  /** The participants that may act; any of them. Empty once finished. */
  next: string[];
  finished: boolean;
  /** The protocol's own bookkeeping. */
  position: Record<string, number>;
};

export type Protocol = {
  start: (args: { participants: Participant[] }) => Turn;
  /** Called after each move that spends a turn. */
  advance: (args: {
    participants: Participant[];
    turn: Turn;
    move: MoveType;
  }) => Turn;
};

export type Phase = {
  name: string;
  /** The roles that act, in order. A role may appear more than once. */
  order: string[];
  /** How many times the order repeats. */
  rounds: number;
};

/**
 * Fixed turns: each phase repeats its order of roles. Any participant of the
 * role may take its turn. A round in which everyone passes ends the phase.
 */
export const turns = (args: { phases: Phase[] }): Protocol => {
  const { phases } = args;
  if (phases.length === 0) throw new Error('A protocol needs a phase.');
  for (const { name, order, rounds } of phases) {
    if (order.length === 0 || !Number.isInteger(rounds) || rounds < 1) {
      throw new Error(`Phase "${name}" needs an order and one round or more.`);
    }
  }

  const at = (input: {
    participants: Participant[];
    phase: number;
    round: number;
    slot: number;
    passes: number;
  }): Turn => {
    const { participants, ...position } = input;
    const phase = phases[position.phase];
    if (!phase) return { phase: null, next: [], finished: true, position };
    const role = phase.order[position.slot];
    const next = participants.filter((item) => item.role === role);
    if (next.length === 0) {
      throw new Error(`Phase "${phase.name}" needs a "${role}" participant.`);
    }
    return {
      phase: phase.name,
      next: next.map((item) => item.id),
      finished: false,
      position,
    };
  };

  return {
    start: ({ participants }) => {
      for (const role of phases.flatMap((phase) => phase.order)) {
        if (!participants.some((item) => item.role === role)) {
          throw new Error(`The protocol needs a "${role}" participant.`);
        }
      }
      return at({ participants, phase: 0, round: 0, slot: 0, passes: 0 });
    },

    advance: ({ participants, turn, move }) => {
      const { phase = 0, round = 0, slot = 0, passes = 0 } = turn.position;
      const { order, rounds } = phases[phase]!;
      const passed = passes + (move === 'pass' ? 1 : 0);
      if (slot + 1 < order.length) {
        return at({
          participants,
          phase,
          round,
          slot: slot + 1,
          passes: passed,
        });
      }
      const over = round + 1 >= rounds || passed === order.length;
      return at({
        participants,
        phase: over ? phase + 1 : phase,
        round: over ? 0 : round + 1,
        slot: 0,
        passes: 0,
      });
    },
  };
};
