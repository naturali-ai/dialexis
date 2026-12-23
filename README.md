# Dialexis

Dialexis runs structured discussions between people, LLMs and code. It records
every argument in a graph and computes, in code, which conclusions stand.

LLMs propose, code decides: a model never changes the state of a discussion
directly.

## Packages

| Path | What |
| --- | --- |
| [`packages/core`](packages/core/README.md) | `@naturali/dialexis`: the graph, moves, turns, event log and evaluator |

The core knows nothing about LLMs, storage or any domain, and depends on no
naturali package.

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## License

[Apache-2.0](LICENSE)
