# THE LAW v2 conventions

- Work on `rebirth/*` branches. Never push to `main`, never deploy, never delete a branch listed in `docs/ARCHIVE.md`.
- This repository is public: no plot, twist or ending in code, tests, docs or commit messages.
- `core/` is pure: no DOM, no clock, no randomness, no renderer, no dependency. State is always replayed from the journal, never stored.
- Nothing may be held against the player unless an event in the journal says they did it.
- Same for `stage/`: seeded randomness only. A scene is data; adding one must never require touching `stage/` or `web/`.
- Never record or expose how long a player took to decide.
- Scenes, portraits and voices live in `private/`, which is not committed while the repository is public.
- No moral score, no praise, no diagnosis, no analytics, no network transmission of what the player does.
- French is the writing language; English must exist for every phrase before a feature is done. A sentence is assembled inside a language catalogue, never by concatenating translated pieces elsewhere.
- Code, identifiers and comments are in English. Documentation is in French.
- Every AI-generated asset that ships is logged with its tool, prompt and date (store disclosure depends on it).
- Run `pnpm check` before committing. Record a change of direction in `docs/DECISIONS.md`.
