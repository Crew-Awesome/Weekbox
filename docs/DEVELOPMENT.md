# Development

WeekBox 3 uses Tauri 2, a Rust backend, and a React/TypeScript frontend bundled by Vite. Native application operations are implemented in Rust; the frontend communicates with them through Tauri commands. Local library metadata is stored using SQLite.

## Requirements

- Node.js 22 and npm
- Stable Rust through [rustup](https://rustup.rs/)
- Git
- The system dependencies specified in the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/)

| Operating system | Additional requirements |
| --- | --- |
| Windows | MSVC C++ build tools and Microsoft Edge WebView2 |
| Linux | The distribution's native build tools and WebKitGTK 4.1 development dependencies |
| macOS | Xcode or Xcode Command Line Tools |
| Android (experimental) | JDK, Android SDK and NDK, configured as described in the Tauri prerequisites |

For Linux, follow the distribution-specific instructions from Tauri and consult the project's [build workflow](../.github/workflows/build.yml) for the CI dependencies. Build and test on the target operating system whenever possible.

## Getting started

```bash
git clone --branch v3 https://github.com/Crew-Awesome/Weekbox.git
cd Weekbox
npm ci
npx tauri dev
```

Use `npx tauri dev` for native development. `npm run dev` starts only the Vite frontend and does not provide native filesystem, download, library, or game-launch services.

If the development server port is occupied, stop your own previous development instance before retrying. Do not terminate unrelated processes.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/features/` | Feature views and workflows, including browsing, library, settings and news |
| `src/components/` | Shared UI components, organized into atoms, molecules, organisms and templates |
| `src/core/native/` | Frontend adapters for native application commands |
| `src/core/i18n/` | Localization configuration and translation catalogs |
| `src/assets/` | Fonts, icons, artwork and other bundled assets |
| `src/root.css` | Shared styling and theme rules |
| `src-tauri/src/commands/` | Tauri command handlers |
| `src-tauri/src/services/` | Library, downloads, engines and platform-specific implementation |
| `src-tauri/src/models/` | Native data structures |
| `src-tauri/tauri.conf.json` | Tauri configuration, application security and packaging |
| `.github/workflows/build.yml` | Platform builds and release packaging |

Keep feature-specific logic within its feature. Reuse existing shared controls rather than duplicating them, and keep filesystem and process operations behind native commands. Avoid hard-coded operating-system paths.

## Localization

WeekBox uses i18next and react-i18next. The translation catalogs live under `src/core/i18n/locales/<locale>/translation.json`.

The available locales are English, German, Spanish, French, Indonesian, Italian, Polish, Portuguese, Brazilian Portuguese, Russian, Turkish, Simplified Chinese and Traditional Chinese.

When adding visible text:

1. Add an English translation key and use the existing localization hooks in the component.
2. Update all supported catalogs using UTF-8. Preserve interpolation variables and supply the correct plural forms.
3. Check the actual interface, including longer translations, native language names, and missing glyphs.

```bash
npm run i18n:validate
```

The available `npm run i18n:extract` and `npm run i18n:status` commands can help maintain the catalogs. Review their output before committing. Catalog validation is not a substitute for checking untranslated strings in components.

## Verification

Run the checks that apply to your changes:

```bash
npm run build
npm run i18n:validate
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
git diff --check
```

For changes to Rust logic, run the existing relevant regression tests:

```bash
cargo test --locked --manifest-path src-tauri/Cargo.toml --lib
```

Use disposable test libraries for migration, reset and deletion workflows. Never use a contributor's real library for destructive testing without their agreement. Check first-run setup, downloads, imports, and the affected launch paths in the native application when relevant.

A successful build or executable-format test does not prove a game actually launches. Report which platforms and real engines were tested, and identify anything that remains unverified. Launch diagnostics are stored under the application's data directory in `launch-logs` when available.

## Build packages

Run the build command for your current operating system from the repository root.

### Windows

```bash
npx tauri build --bundles nsis
```

### Linux

```bash
npx tauri build --bundles appimage,deb,rpm
```

Linux builds require the matching native system dependencies, and runtime compatibility varies by distribution.

### macOS

On a Mac, install the Rust targets for both architectures before producing a universal binary:

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --target universal-apple-darwin --bundles app,dmg
```

Desktop packages are normally written beneath `src-tauri/target/`, in the corresponding release bundle directory. Android is an experimental target; consult the workflow and [Tauri Android prerequisites](https://v2.tauri.app/start/prerequisites/) for its build setup.

## Releases and updates

Release publishing is handled by [GitHub Actions](https://github.com/Crew-Awesome/Weekbox/actions). Ordinary local and branch builds are not signed updater releases.

Maintainers should keep application versions consistent, review the release notes, verify CI artifacts, and confirm the published version tag matches the Tauri configuration. The signed updater workflow requires the project's configured signing credentials. Never commit private signing keys, passwords, or tokens.

The desktop updater is intended for NSIS, AppImage, and macOS app installations with valid signed updater artifacts. DEB, RPM, Android, and development builds are not supported by the desktop updater. An updater signature does not replace Windows publisher signing or Apple's code signing and notarization.

The V2 updater uses a different package format. Do not publish V3 artifacts under legacy V2 update filenames. The initial RC uses manual prerelease updates; confirm the stable manifest and channel behavior before changing this policy.

Refer to the [Tauri updater documentation](https://v2.tauri.app/plugin/updater/) and the repository workflow for implementation details.
