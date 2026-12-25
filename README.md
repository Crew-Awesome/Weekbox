<p align="center">
  <img src="src/assets/icons/weekbox-logo.png" alt="WeekBox logo" width="100">
</p>

<h1 align="center">WeekBox</h1>

<p align="center">
  A reimagined launcher for Friday Night Funkin' mods.
</p>

<p align="center">
  <a href="https://weekbox.immalloy.com/">Website</a> ·
  <a href="https://github.com/Crew-Awesome/Weekbox/releases">Downloads</a> ·
  <a href="https://discord.gg/BEgEYjba5f">Discord</a> ·
  <a href="https://gamebanana.com/tools/23228">GameBanana</a>
</p>

> WeekBox 3 is a complete rewrite of the launcher. The initial 3.0 release candidate is intended for testing, not as a mandatory replacement for WeekBox 2. Check the release notes before installing.

## Features

- Discover and download Friday Night Funkin' mods from GameBanana.
- Install, organize, and launch mods from a local library, with favorites and collections.
- Manage multiple engine installations, import custom engines, and import local mods.
- Track downloads, manage storage, and read the official Funkin' Blog.
- Customize the launcher and choose from 13 interface languages.

WeekBox is built with Tauri 2, Rust, React, TypeScript, and Vite.

## Download

Choose a package from [GitHub Releases](https://github.com/Crew-Awesome/Weekbox/releases) for your platform.

| Platform | Package |
| --- | --- |
| Windows (x64) | NSIS installer (.exe) |
| Linux (x86_64) | AppImage, DEB, RPM |
| macOS (Intel and Apple silicon) | Universal DMG |

WeekBox 3 currently supports desktop platforms only. Desktop packaging is supported by the build workflow. Game and engine compatibility depends on the operating system, architecture, and individual engine or mod. Native Linux and macOS launching has not been fully runtime-verified for the initial release candidate.

Android support is deferred to a future release. Android implementation and configuration remain in the repository, but no Android builds or release packages are currently produced.

Windows and macOS may display operating-system security warnings for unsigned packages. See the release notes for platform-specific limitations.

## Development

Install Node.js 22, stable Rust, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your operating system.

```bash
git clone --branch v3 https://github.com/Crew-Awesome/Weekbox.git
cd Weekbox
npm ci
npx tauri dev
```

See the [development guide](docs/DEVELOPMENT.md) for build commands, project structure, and verification instructions.

## Community

WeekBox is developed by Crew Awesome and its contributors. Bug reports, translations, design work, testing, and code contributions are welcome.

- [Report a bug or suggest a feature](https://github.com/Crew-Awesome/Weekbox/issues)
- [Read the contribution guidelines](CONTRIBUTING.md)
- [Read the code of conduct](CODE_OF_CONDUCT.md)
- [Meet the contributors](CREDITS.md)
- [Read release notes](https://github.com/Crew-Awesome/Weekbox/releases)

## License

WeekBox's source code is released under the [MIT License](LICENSE). Third-party assets and dependencies retain their respective licenses.

WeekBox is an independent community project and is not an official Friday Night Funkin' launcher.
