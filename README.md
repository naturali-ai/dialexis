# Dialexis

Dialexis runs structured discussions between people, LLMs and code. It records
every argument in a graph and computes, in code, which conclusions stand.

LLMs propose, code decides: a model never changes the state of a discussion
directly.

## Packages

| Path | What |
| --- | --- |
| [`packages/core`](packages/core/README.md) | `@naturali/dialexis`: the graph, moves, turns, event log and evaluator |
| [`packages/function`](packages/function/README.md) | The core as a naturali function, and how to deploy a debate |
| [`formations`](formations/debate.yaml) | A naturali template: two agents that debate a topic |

The core knows nothing about LLMs, storage or any domain, and depends on no
naturali package. Use it alone, or deploy the formation.

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## License

[Apache-2.0](LICENSE)
