// The release a set of conventional commits asks for, and the version it makes.
import { readFileSync } from 'node:fs';

const HEADER = /^(?<type>\w+)(?:\([^)]*\))?(?<bang>!)?: /;

const RANK = { none: 0, patch: 1, minor: 2, major: 3 };

const TYPE_BUMPS = {
  feat: 'minor',
  fix: 'patch',
  perf: 'patch',
  refactor: 'patch',
  revert: 'patch',
};

/** `major` for a breaking change, else the bump its type names, else `none`. */
export const bumpOf = ({ message }) => {
  const header = HEADER.exec(message);
  if (!header) return 'none';
  if (header.groups.bang || /^BREAKING[ -]CHANGE: /m.test(message)) {
    return 'major';
  }
  return TYPE_BUMPS[header.groups.type] ?? 'none';
};

/** The largest bump among the messages; before 1.0.0 a breaking change is minor. */
export const nextVersion = ({ version, messages }) => {
  const bump = messages
    .map((message) => bumpOf({ message }))
    .reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'none');
  if (bump === 'none') return null;
  const [major, minor, patch] = version.split('.').map(Number);
  if (bump === 'major' && major > 0) return `${major + 1}.0.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  return `${major}.${minor + 1}.0`;
};

// CLI: `node nextVersion.mjs <version> < messages`, messages NUL-separated;
// prints the next version, or nothing when no commit asks for a release.
if (import.meta.url === `file://${process.argv[1]}`) {
  const messages = readFileSync(0, 'utf8')
    .split('\0')
    .map((message) => message.trim())
    .filter(Boolean);
  const next = nextVersion({ version: process.argv[2], messages });
  if (next) process.stdout.write(next);
}
