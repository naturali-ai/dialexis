<p align="center">
  <img src=".github/readme-banner.jpg" alt="naturali: LLMs propose, code decides. Two different vines meet, twine and hold up one pink blossom." width="100%">
</p>

# Dialexis

Dialexis runs structured discussions between people, LLMs and code: a debate, a
mock hearing, a review of a decision. It records every argument in a graph and
computes, in code, which conclusions stand.

LLMs propose, code decides. A model writes the arguments; it never says who won,
and it never changes the state of a discussion directly.

```bash
npm install @naturali/dialexis
```

## How it works

A participant, human or not, proposes a **move**, such as stating a claim or
giving evidence. For each move, the core:

```mermaid
flowchart LR
  M[Move] --> C{Allowed<br>and valid?}
  C -- no --> E[Error that says<br>how to fix it]
  E --> M
  C -- yes --> R[Record it] --> G[Update<br>the graph] --> S[Compute<br>what stands] --> T[Say who<br>acts next]
  T --> M
```

Take a small dispute. Ana says Leo owes her a window. Each row is one move, and
the last column is what the core computes for Ana's claim, `s1`:

| # | Who | Move | Ana's claim |
| --- | --- | --- | --- |
| 1 | Ana | `assert`: Leo owes her, because his ball broke the window, and whoever breaks something pays for it | supported |
| 2 | Leo | `contest`: denies that his ball broke it. Ana now has to prove it | unsupported |
| 3 | Ana | `attach_evidence`: a photo of his ball among the glass | supported |
| 4 | Leo | `attack`: the rule does not apply, since Ana threw the ball back at the window | unsupported |
| 5 | Judge | `rule`: rejects what Leo said | supported |

Nobody declared a winner at any step. The claim stands or falls because of what
it depends on, and you can always ask what that is.

<details>
<summary>The same dispute in code</summary>

```ts
import { type Domain, play, start, truthTable, turns } from '@naturali/dialexis';

const party = ['assert', 'contest', 'attack', 'attach_evidence'] as const;

const domain: Domain = {
  roles: {
    claimant: { moves: [...party] },
    defendant: { moves: [...party] },
    judge: { moves: [], anytime: ['rule'] },
  },
  protocol: turns({
    phases: [
      { name: 'dispute', order: ['claimant', 'defendant'], rounds: 3 },
    ],
  }),
  evaluator: truthTable,
};

let discussion = start({
  domain,
  participants: [
    { id: 'ana', role: 'claimant' },
    { id: 'leo', role: 'defendant' },
    { id: 'judge', role: 'judge' },
  ],
});

const moves: [string, unknown][] = [
  [
    'ana',
    {
      type: 'assert',
      claim: { text: 'Leo owes Ana a window', formula: 'owes' },
      premises: [
        { text: "Leo's ball broke the window", formula: 'broke' },
        {
          text: 'Whoever breaks something pays for it',
          formula: 'broke -> owes',
          law: 'House rules',
        },
      ],
    },
  ],
  ['leo', { type: 'contest', targets: ['s2'] }],
  [
    'ana',
    {
      type: 'attach_evidence',
      targets: ['s2'],
      evidence: { text: 'His ball is among the glass', source: 'Photo' },
    },
  ],
  [
    'leo',
    {
      type: 'attack',
      target: 'a1',
      claim: { text: 'Ana threw the ball back at the window' },
    },
  ],
  ['judge', { type: 'rule', target: 's3', verdict: 'rejected' }],
];

for (const [participant, move] of moves) {
  const result = play({ domain, discussion, participant, move });
  if (!result.ok) throw new Error(result.error.message);
  discussion = result.discussion;
  console.log(participant, result.evaluation.statements.s1);
}
// ana supported
// leo unsupported
// ana supported
// leo unsupported
// judge supported
```

</details>

## The pieces

| Piece | What it is | Example |
| --- | --- | --- |
| Fact | What is the case. Whoever states it proves it, once contested | "His ball broke the window" |
| Law | What follows from what, with its source. Nobody has to prove it | "Whoever breaks something pays for it" |
| Definition | What a word means here, open to dispute like the rest | "To break is to leave it unusable" |
| Argument | The facts and laws that lead to a claim. Code checks that it follows | broke, broke → owes, so owes |
| Attack | A reason why a statement, an evidence or an argument does not hold | "Ana threw the ball back" |
| Evidence | What backs a fact, and where it comes from | A photo |
| Question | What one participant has to answer another. The answer is evidence | "Where were you?" |
| Ruling | What a judge decides about a point, never about the conclusion | "Leo's reason is rejected" |

You describe your **domain**: the roles, the moves each one may make, the phases
and their order, and the logic that checks arguments. A debate, a hearing and a
design review are three domains over the same core.

## With an LLM

Give the model the discussion and the moves it may make, and pass what it
answers to `play` as is. A bad move changes nothing: it returns an error with a
`code` and a `message` the model can act on, so you can send it back and ask
again. The core never calls a model, so any provider works, and so does a person
in the same seat.

## What it does not do

- **It does not say what is true.** `supported` means that a claim stands in
  this discussion.
- **It does not check sources.** A law or an evidence has to name one, but the
  core does not look it up. Supply the laws yourself when that matters.
- **It does not weigh evidence.** Whoever judges does, with `rule`.
- **It does not read text.** Code checks the formula, such as `broke -> owes`.
  Whether the formula says what the text says is for the participants to dispute.

## Packages

| Path | What |
| --- | --- |
| [`packages/core`](packages/core/README.md) | `@naturali/dialexis`: every move, rule and option |
| [`packages/function`](packages/function/README.md) | The core as a naturali function, and how to deploy a debate |
| [`formations`](formations/debate.yaml) | A naturali template: two agents that debate a topic |

The core has no I/O, knows nothing about LLMs, storage or any domain, and
depends on no naturali package. A discussion is plain JSON: store it anywhere.

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Every push to `main` publishes `@naturali/dialexis` when its commits ask for it:
`feat` is a minor, `fix` a patch. Before 1.0.0, a minor can break the API.

## License

[Apache-2.0](LICENSE)
