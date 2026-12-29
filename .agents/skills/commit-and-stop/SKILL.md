---
name: commit-and-stop
description: Use before every git commit. Commits work on a feature branch locally and stops there — no push, no merge into the default branch — unless the user explicitly asks for that step in this turn.
---

# Commit and stop

Pushing or merging is often irreversible here: editors auto-push the default branch, and CI
deploys it (sometimes with database migrations). So the default is: **commit locally, then stop.**

## Every commit

1. `git branch --show-current` — run it before **each** commit, not just the first. Editors and
   other sessions switch, merge and delete branches between turns.
2. On `main`/`master`/the default branch? Create a branch first: `feat/<task>`, `fix/<task>`,
   `refactor/<task>`, `chore/<task>`.
3. `git status --short` — stage only files you changed for this task, by path. Never `git add -A`
   blindly. Never stage `.idea/`, `.env*` (except `.env.example`), credentials, or `dist/`.
4. Commit in the repo's own style (check `git log -5`). The repo's `AGENTS.md` decides trailers
   and message format.
5. Report: branch, short SHA, one-line summary. Then **stop**.

## Never, unless the user asked for it in this turn

- `git push` (any remote, any branch)
- merging or fast-forwarding into the default branch
- `--force`, `reset --hard`, `branch -D`, deleting remote branches
- rewriting commits that might already be pushed

"Ship it" or approval of a plan earlier does **not** authorize a push now. Ask.

## If a hook or check fails

Fix the cause and make a **new** commit. Don't `--no-verify` and don't amend a commit that
didn't happen.
