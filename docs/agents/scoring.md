# Mahjong rules and scoring

Keep mahjong rules and scoring calculations in modules that can be tested independently of the UI.

- Add or update automated tests whenever scoring logic changes. When an established rule changes, also update the [documented scoring rules](../scoring-rules.md).
- Test both valid and invalid hand configurations. For the rule being changed, cover applicable edge cases such as fu rounding, han limits, and scoring exceptions.
- Check expected scores against the documented rules and independently checked examples.
