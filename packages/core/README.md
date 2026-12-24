# @naturali/dialexis

The core of [Dialexis](https://github.com/naturali-ai/dialexis): a library with
no I/O. It takes a proposed move, checks it, records it, updates the argument
graph, computes what stands and says who acts next.

```bash
npm install @naturali/dialexis
```

New here? [How it works](https://github.com/naturali-ai/dialexis#how-it-works)
follows one discussion from start to end. This page is the reference.

```ts
import { type Domain, play, start, truthTable, turns } from '@naturali/dialexis';

const domain: Domain = {
  roles: {
    pro: { moves: ['assert', 'attack', 'defend'] },
    con: { moves: ['assert', 'attack', 'defend'] },
    teacher: { moves: [], anytime: ['rule'] },
  },
  protocol: turns({
    phases: [{ name: 'debate', order: ['pro', 'con'], rounds: 4 }],
  }),
  evaluator: truthTable,
};

const discussion = start({
  domain,
  participants: [
    { id: 'ana', role: 'pro' },
    { id: 'model', role: 'con' },
    { id: 'rui', role: 'teacher' },
  ],
});

const result = play({
  domain,
  discussion,
  participant: 'ana',
  move: {
    type: 'assert',
    claim: { text: 'It rained', formula: 'rain' },
    premises: [
      {
        text: 'If it rains, the ground gets wet',
        formula: 'rain -> wet',
        law: 'Common experience',
      },
      { text: 'The ground is wet', formula: 'wet' },
    ],
  },
});

if (result.ok) {
  console.log(result.evaluation.arguments.a1);
  // { validity: 'invalid', counterexample: { rain: false, wet: true }, … }
  console.log(result.discussion.turn.next); // ['model']
}
```

`play` never throws for a bad move: it answers `{ ok: false, error }`, with a
`code` and a `message` an LLM can act on. `move` is checked at run time, so pass
what a model wrote as is. `participant` is not: the caller vouches for it.

## Moves

| Move | What it does | Who |
| --- | --- | --- |
| `assert` | States a claim, or gives reasons for one | |
| `attack` | Defeats a statement, an evidence or the step of an argument, with a claim | |
| `contest` | Denies statements without a claim, so that they have to be proved | anyone but the author |
| `defend` | Answers an attack with why it does not hold | |
| `retract` | Takes back a statement, argument, attack, evidence or pending question | its author |
| `reformulate` | Rewords a statement; attacks on the old words do not follow | its author |
| `formalize` | Translates a statement to a formula | |
| `confirm` | Confirms a formula someone else wrote | the statement's author |
| `attach_evidence` | Gives evidence, with its source, for statements | |
| `assign_burden` | Decides who has to prove a statement | |
| `rule` | Decides a premise or an evidence, or opens it again, never a conclusion; lets a question through or strikes it | |
| `ask` | Asks something, about a node or not; whoever `to` names has to answer | |
| `answer` | Answers a question; the answer is evidence | whom it was put to |
| `object` | Objects to a question that waits for its answer | anyone but who asked |
| `pass` | Gives up the turn | |

A role lists the moves it may make in its turn (`moves`), in a given phase
(`phases`) and at any time (`anytime`, which spends no turn). `allowedMoves`
answers what a participant can do now, and `moveSchema` is the Zod schema.

## What stands

Every statement, argument, attack and evidence is `supported`, `unsupported` or
`undecided`:

- A claim with no reasons stands until it is attacked. Once contested, it also
  needs evidence that stands.
- Once its author argued for it, it needs an argument that holds.
- An argument holds when it is valid, its premises stand and nothing defeats it.
- A statement needs the definition of every name in its formula to stand.
- An attack holds while its claim stands and nothing defeats the attack.
- Evidence stands until it is attacked or ruled out.
- A ruling settles a premise or an evidence, over any attack on it.
- What only depends on itself, such as a mutual attack, is `undecided`.

`pivots` answers what decides a statement: the premises and evidence where one
ruling would change its status. It tells whoever judges where to look.

`supported` means that it stands in this discussion, not that it is true, and
`unsupported` that these arguments do not carry it, not that it is false.

## Formulas

`truthTable` reads propositional logic: `!`, `&`, `|`, `->` and parentheses, or
`¬`, `∧`, `∨`, `→`. A name such as `rain` is the same proposition across the
whole discussion. An argument is `unknown`, and so undecided, while one of its
statements has no confirmed formula or when it uses more than 12 names.

`!(p -> q)` is refused. It says that `p` is true and `q` is false, not that `q`
does not follow from `p`: write `p & !q` to say the first, and attack the rule
with a reason to say the second.

Another logic is another `Evaluator`: say which formulas are laws (`formOf`),
check each argument your way and pass the result to `label`, which computes what stands.

## Laws and facts

A fact says what is the case: "he fell". A law says what follows from what, in
general: "what has no support falls". It can be a law of nature, an article of a
code, a policy or common experience. A conclusion usually needs both.

```ts
const premises = [
  { text: 'He had no support', formula: 'no_support' },
  {
    text: 'What has no support falls',
    formula: 'no_support -> falls',
    law: 'Law of gravity',
  },
];
```

| | Fact | Law |
| --- | --- | --- |
| Id | `s1` | `l1` |
| Formula | says what is the case, or none | `p -> q`, always |
| `law` | none | where it comes from |
| Contested with no reason | has to be proved | refused: nobody has to prove a law |
| How to answer it | `contest`, or `attack` with a reason | `attack` with a reason |

- Neither passes for the other: a formula with `->` and no `law` is refused, and
  so is a `law` whose formula has no `->`.
- Attack the law (`l1`) when it does not hold, such as one that was repealed: it
  falls wherever it is used. Attack the argument (`a1`) when the law holds but
  does not apply here, such as an exception.
- What a word of a law covers is a definition, to be attacked and ruled on.

The core checks that a law has a source, not that the source exists or says so.
An application that needs that supplies the laws itself.

## Proof

Whoever states something proves it, but only once it is contested:

1. `ana` states a fact. It stands.
2. `bia` plays `contest`. The fact falls until there is evidence for it.
3. `ana` plays `attach_evidence`. The fact stands again, while that evidence does.

The same holds for the claim of an attack: contest a bare objection, and whoever
made it has to prove it. `assign_burden` with `opponent` puts the proof on the
other side: contesting that statement changes nothing, and it falls only to an
attack.

`unproven` answers what is still to be proved, and by whom. A conclusion, a
law and a definition are not contested nor given evidence. The core does not weigh
evidence: whoever judges does, with `rule`.

## Questions

`ask` with `to` pauses the turn until that participant plays `answer`:

1. `lawyer` asks `witness` something. `turn.next` is `['witness']`.
2. `rival` plays `object`. `turn.next` is whoever can `rule`.
3. `judge` rules the question `accepted`, and the witness has to answer it, or
   `rejected`, and it is struck.
4. The turn goes back to `lawyer`, who can ask again and passes when done.

An answer is evidence (`e1`) for nothing yet. Anyone who may attach evidence
uses it with `{ ref: 'e1' }`, and it can be attacked or ruled out like any other.

- One question is pending at a time. The judge can strike it with no objection.
- List `answer` for the roles that can be asked, `object` in `anytime` and `rule`
  for whoever decides. A question nobody could answer, or an objection nobody
  could rule on, is refused.
- Answers do not count towards `max_moves`; questions do.
- A round in which everyone passes ends the phase, even if they asked questions.
- Without `to`, `ask` is a remark: nobody owes an answer, and it spends the turn.

The core does not know what a witness knows: whoever plays the witness does.

## Definitions

A name in a formula says nothing by itself, and two people can use one name for
two things. A move defines the names it brings:

```ts
const move = {
  type: 'assert',
  claim: { text: 'Schools should ban phones', formula: 'ban' },
  define: [
    { name: 'ban', meaning: 'Phones stay off in class, with no exception.' },
  ],
};
```

- A definition is a statement, with an id such as `d1`: it can be attacked,
  argued for, reworded and ruled on. What uses the name falls with it.
- A name has one definition at a time.
- Its author can reword it until someone else uses the name, so that nobody
  changes what others said.
- `require_definitions: true` in the domain refuses a formula with a name nobody
  defined. Without it, definitions are optional.
- An attack on a definition that uses the disputed name in its own formula
  depends on itself, and is `undecided`: write that attack as text.

## Storing

A discussion is plain JSON. `participants` and `events` are enough to rebuild
it with `replay`, and the first events alone go back to a point. `replay` throws
when an event does not play as it was recorded.
