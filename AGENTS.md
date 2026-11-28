# Project Instructions

## Project Overview
Build a web application that helps beginners learn Japanese mahjong hand scoring by constructing winning hands and calculating yaku, han, fu, and points.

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