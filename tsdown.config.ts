import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/server.ts', 'src/worker.ts', 'src/db/migrate.ts', 'src/db/seed.ts'],
  platform: 'node',
  target: 'node26',
  format: 'esm',
  dts: false,
  sourcemap: true,
  clean: true,
  fixedExtension: false,
  // Runtime packages stay external (installed in the image). Build-time only packages
  // imported by src (react-email) are bundled, keeping its CLI tooling out of production.
  deps: { onlyBundle: false },
  // Migrations ship next to dist/db/migrate.js.
  copy: [{ from: 'src/db/migrations', to: 'dist', flatten: false }],
});
