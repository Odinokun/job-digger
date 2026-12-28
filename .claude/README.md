# .claude - Claude Code setup for the project

Permissions, hooks and why there are no skills. The short rules are in [`CLAUDE.md`](../CLAUDE.md#claude-code); this file has the details and the reasons. Hooks are in git, so changing them goes through review like changing a dependency. Permissions live in the author's personal settings and are described below.

## Permissions

**Permissions live globally, in the author's `~/.claude/settings.json`, not in the project.** This project has no special needs, and one set of rules for every repository lets Claude work without the author at the keyboard. The file is outside git, so the list below is a description, not a copy: the file itself is the source of truth. `/permissions` shows and edits it interactively. The session runs in auto mode (`defaultMode: "auto"`): an action that matches no rule is judged by a background classifier.

The goal is as few prompts as possible while secrets, databases and personal files stay closed:

- **`allow`** - no prompt: branches (`git switch`, `checkout -b`, `fetch`, `pull`, `add`, `commit`, `branch -D`, `stash`), push **only** to prefixed branches (`git push -u origin feat/*`, likewise `fix/`, `docs/`, `chore/`, `test/`, `refactor/`, `ci/`) and deleting such a branch on the remote after the merge (`git push origin --delete feat/*`; `main` stays behind the `git push * main*` deny), own PRs (`gh pr create/edit/view/list/checks/diff`, `gh run view/list`), checks (`npm test`, `npm run test*`, `lint`, `format*`, `build`, `db:check`, `db:generate`, `npm ci`, `npx vitest/tsc/prettier/eslint/playwright`, `npx next dev/typegen`), `npm view` (package metadata from the registry, read-only; installing stays in `ask`), `docker compose ps/logs`, `curl -s` to localhost.
- **`ask`** - with a prompt: `gh pr merge` (Claude never runs it, only the author merges), new dependencies (`npm install`, `npm i`, `npm uninstall`, `npm install-scripts`), development database data (`npm run db:seed*`, `npm run db:psql`, `docker compose exec`), `docker compose down`, `launchctl`.
- **`deny`** - forbidden:
  - secrets: reading `.env` and `.env.*` (except `.env.example`), `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.config/gh`, `cp .env*`, `grep ... .env*`;
  - history and `main`: a bare `git push` and `git push -q` (only with an explicit branch), push to `main`/`master`, `--force`/`-f`, `reset --hard`, `git clean`, `commit --amend`, `gh repo delete`, `gh release delete`;
  - databases: `npm run db:migrate` (Claude never runs it directly; the development database migrates itself on `npm run dev` through `predev`, [README](../README.md#running-locally)), `drizzle-kit migrate/push`, `dropdb`, `DROP DATABASE`/`DROP TABLE`, `docker compose down -v`/`--volumes`, `docker volume rm/prune`, `docker system prune`;
  - file system: `rm -rf`, `rm -fr`, `sudo`.
- **`blockReadsOutsideWorkingDirectories: true`** - Read, Grep and Glob refuse paths outside the session folders, and Claude Code always prompts for a shell command with such a path. This keeps personal files closed, and it is why Claude keeps temporary files inside the repository rather than in the system `/tmp`.

Why push and PRs are in `allow` rather than `ask`. They used to be in the project's `ask`: the classifier let the same commands through one time and refused them the next, and `ask` at least gave a predictable prompt. But a prompt on every push kept the author at the keyboard. Push is now predictable another way: a prefixed branch always goes through, a bare push and a push to `main` are always refused, and a mistake in a PR is caught by the author's review, since the merge stays with the author.

Syntax details are in the [Claude Code documentation](https://code.claude.com/docs/en/permissions). Worth knowing before editing:

- The order of checks is `deny`, then `ask`, then `allow`; the first match wins. So "prompt for every push except feat/* branches" cannot be written: the broader `ask` would beat the narrower `allow`. Hence a narrow `allow` plus targeted `deny` rules.
- Lists from different files (personal, project, local) are added together, not replaced. An `ask` in the project would beat the global `allow`, which is why the project's `settings.json` has no `permissions` block.
- A `Read(...)` rule in `deny` applies not only to the Read tool but also to Bash commands that Claude Code recognises as reading a file: `cat`, `head`, `tail`, `sed`, `tee`. `grep` is not among them, hence the separate `Bash(grep * .env*)`.
- **`.env.example` and negation.** `Read(**/.env.*)` also blocks `.env.example`, even though it is in git and is the only list of environment variables. The exception is a negation, `Read(!.env.example)` (and `Read(!**/.env.example)`), and it has to come **after** the broader rule and **in the same file**: an `allow` does not make an exception to a `deny`.
- In a compound command every part must be allowed separately, so an `allow` for tests does not open `npm test && rm -rf /`. A `cd` into the session folder is read-only, and also unnecessary: the shell already starts at the repository root.
- Argument rules are fragile and are not a security boundary: `git -C . push` gets around `Bash(git push ...)` ([documentation](https://code.claude.com/docs/en/permissions)). They protect against mistakes, not against an attacker.
- **What still triggers a prompt despite these rules** (checked 24.11.2026, again 05.12.2026): a path outside the repository, the session scratchpad in `/private/tmp` included (temporary files therefore go only to `_temp/`, which is in `.gitignore`), editing or creating files through `python3`, `node -e`, `sed -i` or `cat > file <<EOF` instead of Edit/Write, reading with `sed -n` instead of Read (any `sed` script outside the allow list prompts), shell variables and loops (`f=$(ls ...)`, `for i in $(seq ...)`), `${...}` inside a heredoc, and an environment variable prefix such as `VERCEL=1 npx next dev` (the `npx next dev *` rule does not cover it) (the classifier cannot verify arbitrary code, and the Prettier hook does not see such edits), and `$(...)` substitution, which is why the PR text is written to `_temp/pr-body.md`, passed with `gh pr create --body-file` and deleted right after: GitHub keeps the text. The general rules for avoiding prompts are in the author's global `~/.claude/CLAUDE.md`, since they apply to every project.
- Rules are re-read during a session, without a restart ([documentation](https://code.claude.com/docs/en/settings)).
- Classifier settings (`autoMode`) are read only from `~/.claude/settings.json`. Its rules: `claude auto-mode defaults`; the effective config: `claude auto-mode config`.
- Choosing "don't ask again" at a prompt writes a rule into the personal `.claude/settings.local.json`. That file is outside git, and therefore outside Prettier too (`.prettierignore`). To undo such a rule, delete it from that file.

## Hooks

Configuration in `.claude/settings.json`, scripts in `.claude/hooks/`. All of it is in git: a hook change goes through review like a dependency change, because hooks run automatically with the author's rights.

| Event         | What it does                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `PreToolUse`  | `protect-files.sh` blocks Write/Edit in `.env*` (except `.env.example`), `package-lock.json` and migrations in `drizzle/` |
| `PostToolUse` | `format-file.sh` runs Prettier and `eslint --fix` on the changed project file                             |

- A new script in `.claude/hooks/` must have the executable bit (`chmod +x`): without it the hook fails silently, and the protection only looks configured.
- `protect-files.sh` blocks only Write/Edit, not `Bash`. It does not protect the lock file and secrets from commands in the terminal.
- Hook messages go to stderr: whatever a hook writes to stdout never reaches Claude.
- `format-file.sh` skips files outside the project root: there is no `eslint.config.*` there, ESLint exits with code 2, and the step looks failed although the file was written. The check lives in the script rather than in the hook's `if` field, because `if` holds exactly one permission rule, and one rule cannot cover both `Write` and `Edit`.

## Skills

The project has none, and third-party skills are not installed (author's decision, 28.12.2026).

- **Why.** In December 2026 the skills.sh catalog was flooded with fake skills whose text told the agent to run a malicious script ([Vercel's bulletin](https://vercel.com/kb/bulletin/security-bulletin-malicious-agent-skills-listed-on-skills-sh)). The six that were here (`vercel-react-best-practices`, `tdd`, `heroui-react`, `frontend-design`, `grill-me`, `grilling`) came from their authors' own repositories, not from the fake listings. Still, a skill is third-party text that the agent obeys, and every update would need a new review.
- **What covers their topics.** HeroUI: the official documentation, linked in [`CLAUDE.md`](../CLAUDE.md#stack). Tests: [the project's own rules](../CLAUDE.md#tests-and-tdd), plus the author's personal skill `mrd-tdd`, kept outside this repository. Next.js: the docs in `node_modules/next/dist/docs/`, which match the installed version. The look of the app: [the UI rules](../src/app/README.md#ui-rules).
- **`neon-postgres`** from `neondatabase/agent-skills` was turned down earlier (checked 04.12.2026): Snyk rated it high risk for advice that contradicts the project rules. The agent fetches the connection string and writes it to `.env` itself, and the skill shows destructive Neon CLI commands (`branches reset`, `computes delete`). The facts the project needs are in [`src/server/db/README.md`](../src/server/db/README.md#neon).
