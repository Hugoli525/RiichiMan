# Project Instructions

## Project Overview
Build a web application that helps beginners learn Japanese mahjong with multiple features, including but not limited to, learning hand scoring by constructing winning hands and calculating yaku, han, fu, and points.

## Development Principles
- Keep mahjong rules and scoring calculations separate from the UI.
- Use TypeScript for application code.
- Keep scoring logic modular and easy to test.
- Do not introduce a backend unless a feature requires it.
- Do not change established scoring rules without updating the relevant documentation and tests.

## Testing Requirements
- Add or update automated tests whenever scoring logic changes.
- Test both valid and invalid hand configurations.
- Cover edge cases involving fu rounding, han limits, and scoring exceptions.
- Verify scoring results against documented rules and independently checked examples.
- Run the relevant tests before considering a task complete.

## Code Quality
- Prefer small, focused changes.
- Avoid unnecessary dependencies.
- Keep components reusable and accessible.
- Explain significant architectural decisions and assumptions.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `Hugoli525/RiichiMan`; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Use `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository using root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
