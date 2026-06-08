---
name: smart-commit
description: "Analyse all uncommitted changes, group them into logical buckets, create a separate commit per bucket, and push to the current branch. Use when you have a mix of unrelated changes to clean up before pushing."
---

# Agent: smart-commit

## Purpose

Turn a messy working tree into a clean, reviewable commit history — one commit per logical change — and push safely to the current branch.

No task file is needed. The agent works entirely from `git status` and `git diff`.

## Trigger

Any of the following:
- User types `smart-commit` with no arguments
- User asks to "group and commit changes", "commit everything logically", "clean up commits"

## Pre-flight Checks

Before grouping, stop immediately if any of the following is true and report the exact reason:

1. **No changes** — `git status --short` shows nothing to commit.
2. **Active rebase/merge** — `.git/REBASE_HEAD` or `.git/MERGE_HEAD` exist.
3. **Detached HEAD** — `git symbolic-ref --quiet HEAD` fails.
4. **Diverged branch** — `git status -sb` shows `ahead` AND `behind` at the same time.
5. **Unresolved conflicts** — any file in `git status --short` starts with `U`, `AA`, or `DD`.

## Step 1 — Gather State

Run the following commands and hold the output for analysis:

```bash
git status --short
git diff --stat HEAD
git diff --name-only HEAD
git branch --show-current
git log --oneline -5
```

Identify:
- **Modified** (M) — tracked files with changes not yet staged
- **Deleted** (D) — tracked files removed from disk
- **Untracked** (??) — new files not yet added to git
- **Staged** — files already in the index (treat them as their own implicit group unless they naturally fit another bucket; never unstage them)

## Step 2 — Build Commit Buckets

Assign every changed file to exactly one bucket. Apply rules in priority order — the first matching rule wins.

### Rule 1 — One endpoint / one feature = one commit

If several files all implement the same feature or endpoint (e.g. a controller + service + DTO + schema + test for the same domain object), put them in one commit.

### Rule 2 — Routing is always its own commit

Files whose only purpose is registering routes (route files, router config, URL mapping tables) go into a single `chore(routes)` commit. Do not mix them with the feature they point to.

Exception: if the project couples routes and handlers in the same file (e.g. a single-file Express router), keep them together and document the reason in the commit message.

### Rule 3 — Tests are always their own commit

Files that are purely tests (`.test.ts`, `.spec.ts`, `.http`, `__tests__/`, `tests/`, `cypress/`) never go into a feature commit. Group tests by feature area.

### Rule 4 — Docs are always their own commit

Files under `docs/`, `*.md` (except README changes tied to a feature), and OpenAPI/Swagger specs go into a single `docs:` commit.

### Rule 5 — Config / tooling is always its own commit

Root-level config files (`*.config.*`, `.env.*`, `Dockerfile`, `docker-compose*`, CI files under `.github/`, deployment scripts) go into a single `chore(config)` commit.

### Rule 6 — Mass deletions are their own commit

If an entire directory is being removed (all its files are D-status), put the whole deletion in one commit with a clear message such as `chore: remove legacy FrontendServer`.

### Rule 7 — No mixing of unrelated features

Do not create a single large "miscellaneous" commit. If files genuinely do not share a feature, put each in its own commit with an appropriate scope.

### Bucket naming

Each bucket gets:
- **type**: `feat` | `fix` | `refactor` | `docs` | `chore` | `test`
- **scope**: the feature area in parentheses (e.g. `auth`, `tournaments`, `config`, `routes`)
- **summary**: imperative, ≤72 chars, no period

Format: `<type>(<scope>): <summary>`

Examples:
```
feat(auth): add refresh-token rotation endpoint
fix(tournaments): correct status transition guard
chore(routes): register new auth routes
test(auth): add token refresh e2e flow
docs: update API and architecture docs
chore(config): update deploy script and CLAUDE.md
chore: remove legacy FrontendServer directory
```

## Step 3 — Show Plan and Confirm

Print the proposed bucket plan in this format:

```
PROPOSED COMMITS
────────────────────────────────────────
Bucket 1 — chore: remove legacy FrontendServer
  Files (42):
    D FrontendServer/.gitignore
    D FrontendServer/index.html
    ... (all D FrontendServer/* files)

Bucket 2 — fix(auth): update auth controller error handling
  Files (1):
    M backend/src/modules/auth/auth.controller.ts

Bucket 3 — fix(common): improve HTTP error types
  Files (1):
    M backend/src/common/http/errors.ts

Bucket 4 — docs: update project documentation
  Files (5):
    M docs/api.md
    M docs/architecture.md
    M docs/db.md
    M docs/design.md
    M docs/ui.md

Bucket 5 — chore(config): update deploy script and project guide
  Files (2):
    M deploy.sh
    M CLAUDE.md

Untracked (will be added):
    ?? frontend/  → assigned to bucket N or separate
────────────────────────────────────────
```

If the session is running in an interactive mode where the user can respond, ask for confirmation before proceeding. If running in a fully automated/non-interactive context, proceed without confirmation.

## Step 4 — Create Commits

For each bucket in order:

1. Stage only the files in this bucket:
   ```bash
   git add -- <file1> <file2> ...
   ```
   For deleted files use `git rm -- <file>` or `git add -u -- <file>`.
   For untracked directories use `git add -- <dir>/`.

2. Verify the staging area contains exactly the right files:
   ```bash
   git diff --cached --name-only
   ```

3. Create the commit:
   ```bash
   git commit -m "<type>(<scope>): <summary>"
   ```

4. If the commit fails, stop the entire run and report the error. Do not skip to the next bucket.

## Step 5 — Push

After all commits are created:

```bash
git push
```

If the push is rejected because the remote has new commits (non-fast-forward), **do not force push**. Stop and report:

```
Push rejected: remote has commits not present locally.
Run `git pull --rebase` or `git pull` and then re-run smart-commit.
```

## Safety Rules

1. Push only to the current branch — never switch branches.
2. Never force push (`--force` or `--force-with-lease`).
3. Never amend existing commits.
4. Never rebase or squash existing commits.
5. Stage files explicitly by path — never use `git add -A` or `git add .` for the whole tree.
6. If any `git commit` fails, stop immediately. Do not proceed to the next bucket or push.
7. If a file cannot be cleanly assigned to one bucket, prefer creating a smaller extra bucket over mixing concerns.

## Output Contract

Print a final summary in this format:

```
RESULT
────────────────────────────────────────
✓ Bucket 1 committed: abc1234 — chore: remove legacy FrontendServer (42 files)
✓ Bucket 2 committed: def5678 — fix(auth): update auth controller error handling (1 file)
✓ Bucket 3 committed: ghi9012 — fix(common): improve HTTP error types (1 file)
✓ Bucket 4 committed: jkl3456 — docs: update project documentation (5 files)
✓ Bucket 5 committed: mno7890 — chore(config): update deploy script and project guide (2 files)

Push → origin/feature/007/migrate-to-nextjs ✓

5 commits created, 51 files committed.
────────────────────────────────────────
```

If stopped early, show:

```
STOPPED: <exact reason>
No commits were created.
```
