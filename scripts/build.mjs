import { build } from 'esbuild'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

await build({
  entryPoints: ['src/host/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  packages: 'external',
  sourcemap: true,
})

await build({
  entryPoints: ['src/client/index.tsx'],
  outfile: 'lib/client.body.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  sourcemap: false,
  external: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})

const body = readFileSync('lib/client.body.js', 'utf8')
writeFileSync('lib/client.js', [
  `window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {`,
  'var module = { exports: {} };',
  'var exports = module.exports;',
  body,
  'return module.exports;',
  '} });',
  '',
].join('\n'))
rmSync('lib/client.body.js')
