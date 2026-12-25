# Contributing to WeekBox

WeekBox is a community project by Crew Awesome. Contributions to development, design, translations, testing and documentation are welcome.

## Getting started

1. Fork the repository and clone the `v3` branch.
2. Read the [development guide](docs/DEVELOPMENT.md) and set up the required tools.
3. Create a branch for your change, based on `v3`.
4. Make and verify your changes before opening a pull request.

For larger features or architectural changes, discuss the idea in an issue or the [WeekBox Discord](https://discord.gg/BEgEYjba5f) first.

## Making changes

- Follow the existing project structure, formatting, theme, and UI patterns. Reuse shared components.
- Keep implementations simple and focused. Add comments when they clarify non-obvious behavior; avoid comments that merely restate the code.
- Use localization keys for interface text and update all supported languages. Preserve correct spelling, accents, placeholders and plurals.
- Consider Windows, Linux and macOS behavior. Do not assume Windows paths or executable formats work everywhere.
- Preserve users' original files, keep permissions and native command scopes narrow, and never commit secrets, personal data, temporary files or build output.

Do not remove required license notices or useful regression tests. Avoid unrelated refactoring or formatting in the same change.

## Before opening a pull request

Run the applicable commands from the [development guide](docs/DEVELOPMENT.md#verification). At minimum, verify the frontend build and any backend or localization changes.

For UI changes, check the relevant themes, window sizes, and translated labels. For native behavior, describe the platform and runtime scenarios you tested. Do not present compilation as evidence that a game launches.

Use disposable data for destructive features, library migrations and storage changes.

## Commit messages

Use short, descriptive titles without prefixes such as `feat:`, `fix:` or `chore:`. Keep each commit focused on one meaningful change.

Examples:

- `Added library collections`
- `Fixed engine release filtering`
- `Improved first-run setup`
- `Updated application translations`

A separate commit body is not required for ordinary changes.

## Pull requests

Open pull requests against the `v3` branch while it is the V3 development branch.

Describe what changed, why it was needed, and how it was verified. Include screenshots or a short recording when changing the interface. Mention untested platforms, limitations, and related issues.

Keep unrelated changes out of the pull request and respond to review feedback before merging.

## Other ways to help

Join the [WeekBox Discord](https://discord.gg/BEgEYjba5f) for translation, creative work, testing, and community support. If you encounter a bug, [open an issue](https://github.com/Crew-Awesome/Weekbox/issues) with reproduction steps and relevant environment details.

By participating, you are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Contributions are made under the repository's [MIT License](LICENSE).
