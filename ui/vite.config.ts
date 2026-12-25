import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  server: {
    proxy: Object.fromEntries(['/api', '/drinkme', '/shots'].map((path) => [path, 'http://localhost:8000'])),
  },
  define: {
    // scripts/deploy.sh sets APP_VERSION=$(git rev-parse HEAD) before
    // `npm run build`, so a running page can tell it's stale (see
    // src/App.tsx). Falls back to 'dev' locally.
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || 'dev'),
  },
  build: {
    outDir: 'build', // served by server/index.js
    target: 'chrome140', // the kiosk is the only browser that opens this
    modulePreload: false,
  },
})
