# Contributing to WeekBox

Thanks for helping improve WeekBox!

## Get started

Install Node.js 22, npm, and the Rust toolchain. Follow [Tauri's system prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. From the project folder, install dependencies and start the app:

```sh
npm install
npx tauri dev
```

## Making changes

Follow the style and UI patterns you see in the surrounding code. Prefer clear names and simple implementations; skip comments unless they explain something that is not clear from the code. Keep changes focused on one useful improvement and avoid adding complexity the change does not need.

Before submitting, run `npm run build` and try your changes in `npx tauri dev`.

## Commits

Use short, natural commit titles like the recent `Add mobile navigation and Browse views` and `Add themes and collection controls`. Do not add prefixes like `feat:` or `fix:`, or a commit description. Keep each commit focused on a meaningful change.

## Pull requests

Briefly describe what changed in your pull request. Include screenshots when the change affects the UI.
