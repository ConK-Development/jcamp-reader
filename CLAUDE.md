# jcamp-reader

Small, dependency-free JCAMP-DX reader (XYDATA and XYPOINTS spectra) for browsers and Node. MIT, public repo in
ConK-Development. Apps install it from a git tag, for example `github:ConK-Development/jcamp-reader#v1.0.0`.
It exists because jcampconverter 11+ is CC-BY-NC-SA-4.0 (non-commercial). The full plan and behaviour rules are in
`docs/plan.md`.

## Licence rules

- Our code is MIT. Write from the spec behaviour in `docs/plan.md`.
- Never add jcampconverter 11 or later, and never copy code from it or from any GPL/LGPL/AGPL/CeCILL source
  (readJDX, JSpecView, nirs4all). The MIT Python `jcamp` may be read as a reference; keep its MIT notice if code
  is closely adapted.
- jcampconverter 10.0.2 (MIT) is a devDependency for the differential and corpus tests only, never a runtime
  dependency. Dependabot ignores its major updates.
- Zero runtime dependencies, no install/prepare/postinstall scripts.

## Test data policy

- Committed test data is invented by us (built in `tests/helpers/encode.ts`).
- The IUPAC JCAMP-DX test files have no licence: never commit them or copies of them. The opt-in corpus test reads
  a local directory from `JCAMP_CORPUS_DIR` and skips when it is unset.

## Tools this repo uses

- `npm test` (vitest), `npm run lint` (eslint and prettier --check), `npm run typecheck`, `npm run build` (tsc to
  `dist/`).
- Corpus run: `JCAMP_CORPUS_DIR=<dir of .jdx/.dx files> npx vitest run tests/corpus.test.ts`.
- `dist/` is committed (apps install from a git tag, with no build step) and must be rebuilt with `npm run build`
  after any change in `src/`; `tests/dist.test.ts` fails when it is stale.
- CI runs on GitHub-hosted runners only (`ubuntu-latest`), never the organisation's self-hosted runners, because the
  repo is public.
- Install from the lockfile with `npm ci`; in a worktree copy `node_modules` instead of installing.
