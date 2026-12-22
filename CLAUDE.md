# CLAUDE.md — Frontend-Only Development Rules

@AGENTS.md

## Summary for Claude Code

This repository is a cloned **CTFd** project. Follow all rules in `AGENTS.md` strictly:

1. **Frontend-only scope:** Only create, modify, or delete files inside `CTFd/themes/` (specifically `CTFd/themes/core/`, or `CTFd/themes/admin/` only when explicitly requested).
2. **Never touch backend or infrastructure:** Do **not** edit, create, or delete any `*.py` file, `CTFd/api/`, `CTFd/models/`, `CTFd/admin/`, `CTFd/forms/`, `CTFd/schemas/`, `CTFd/utils/`, `CTFd/plugins/`, `migrations/`, `tests/`, `conf/`, `scripts/`, `Dockerfile`, `docker-compose.yml`, `Makefile`, `pyproject.toml`, `requirements.txt`, or `CTFd/config.ini`.
3. **Stop on backend requirements:** If a task requires backend changes (new API routes, DB columns, server-side validation, auth changes, or Python logic), stop immediately without editing backend files and explain what backend capability is missing.
4. **Preserve backend contracts:** In `CTFd/themes/*/templates/`, never alter `window.init`, CSRF `nonce` inputs, form `action`/`method`/`name` attributes, `Assets.*`/`Plugins.*` hooks, or `{% trans %}` wrappers.
5. **Build & verify:** Edit `assets/` (never hand-edit `static/`), run `yarn --cwd CTFd/themes/core build` and `yarn --cwd CTFd/themes/core lint`, and confirm via `git status` / `git diff --name-only` that all code changes remain strictly inside `CTFd/themes/`.
