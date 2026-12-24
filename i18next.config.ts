import { defineConfig } from 'i18next-cli'

export default defineConfig({
  locales: [
    "en",
    "de",
    "es",
    "fr",
    "id",
    "it",
    "pl",
    "pt",
    "pt-BR",
    "ru",
    "tr",
    "zh",
    "zh-TW"
  ],
  extract: {
    input: "src/**/*.{ts,tsx}",
    output: "src/core/i18n/locales/{{language}}/translation.json"
  }
})