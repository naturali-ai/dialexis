# Dialexis on naturali

Runs [`@naturali/dialexis`](../core/README.md) as a
[naturali function](https://naturali.ai/docs/modules/functions), with each
debate kept as one item of a collection.
[`formations/debate.yaml`](../../formations/debate.yaml) deploys it with two
agents that debate a topic.

## Deploy

```bash
pnpm install && pnpm --filter @naturali/dialexis build

naturali create-formation \
  --project-id "$PROJECT_ID" \
  --name dialexis \
  --template @formations/debate.yaml \
  --parameters "{\"ProviderId\":\"$PROVIDER_ID\",\"Model\":\"$MODEL\"}"
```

## Start a debate

A task is one debate. `debate` is the key it is kept under: use a new one each
time.

```bash
naturali create-task \
  --project-id "$PROJECT_ID" \
  --workflow-id "$WORKFLOW_ID" \
  --title 'Phones in class' \
  --payload '{"topic":"Schools should ban phones in class"}' \
  --tool-context '{"debate":"phones-1"}'
```

Read the task to follow it: `payload.view` is the debate as text,
`payload.claim` the thesis and whether these arguments support it, and
`payload.statements` the status of each statement.

## Judge it

After four rounds the task waits in `judgment` for a person, because whoever
speaks last has an unanswered attack. `payload.pivots` lists what
decides the thesis, with what it becomes under each ruling.

Rule on as many as you need. Each answer has the thesis and the pivots
recomputed:

```bash
naturali invoke-function \
  --project-id "$PROJECT_ID" \
  --function-id "$FUNCTION_ID" \
  --input "{\"action\":\"play\",\"collection\":\"$COLLECTION_ID\",\"debate\":\"phones-1\",\"participant\":\"moderator\",\"move\":{\"type\":\"rule\",\"target\":\"s2\",\"verdict\":\"rejected\"}}"
```

A law, such as `l1`, and a definition, such as `d1`, are ruled on like a
premise.

Then end the debate:

```bash
naturali transition-task \
  --project-id "$PROJECT_ID" \
  --task-id "$TASK_ID" \
  --transition judged
```

The moderator can also rule while the debate runs.

## How it works

1. The `next` state calls the function, which says who acts.
2. That agent's state gives it the debate and one tool. The tool pins the role
   and the debate, so an agent can neither speak for another nor reach another
   debate.
3. The task comes back to `next`. An agent that made no move passes.

Two moves at once are safe: a write names the version it read, and the one that
arrives late is checked again against what is stored.

`src/domain.ts` holds the roles, the moves, the four rounds and the judgment.

## Limits

- A collection item holds 64 KB, about 55 moves.
- A task makes 50 automatic transitions in a row, which is 24 turns.
