import react from '@vitejs/plugin-react'
import {
  defineStellarViteConfig,
  egonFaviconPlugin,
} from '@stellar-enclosure/stellar-enclosure-web-shared/vite-plugin'
import { defineConfig, mergeConfig } from 'vitest/config'

const baseConfig = defineStellarViteConfig({
  appCode: 'tianshu',
  port: 18152,
  defaultBasePath: '/',
  reactPlugin: react(),
  // index.html supplies the base-aware icon URL. The SDK plugin serves and emits the file.
  faviconOptions: false,
  plugins: [{ ...egonFaviconPlugin(), transformIndexHtml: undefined }],
  testGlobals: true,
  testExclude: ['e2e/**', 'node_modules/**', 'dist/**'],
})

export default defineConfig((env) =>
  mergeConfig(baseConfig(env), {
    test: {
      testTimeout: 60000,
      hookTimeout: 30000,
      server: {
        deps: {
          inline: ['@stellar-enclosure/stellar-enclosure-web-shared'],
        },
      },
      coverage: {
        reporter: ['text', 'html'],
      },
    },
  }),
)
