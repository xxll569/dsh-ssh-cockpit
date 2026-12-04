import { rollup } from 'rollup'
import nodeResolve from '@rollup/plugin-node-resolve'
import commonjs from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import ts from 'typescript'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const bundleDir = resolve(__dirname, '../bundle')
mkdirSync(bundleDir, { recursive: true })

function tsAndCssPlugin() {
  return {
    name: 'ts-and-css',
    transform(code, id) {
      const cleanId = id.split('?')[0]
      const ext = extname(cleanId)
      if (ext === '.css') {
        return { code: `export default ${JSON.stringify(code)};`, map: null }
      }
      if (ext === '.ts' || ext === '.tsx') {
        const result = ts.transpileModule(code, {
          fileName: cleanId,
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.React,
            jsxFactory: 'React.createElement',
            jsxFragmentFactory: 'React.Fragment',
            esModuleInterop: true,
            sourceMap: false,
          },
        })
        return { code: result.outputText, map: null }
      }
      return null
    },
  }
}

// 1. Bundle Host plugin
const hostBundle = await rollup({
  input: resolve(__dirname, 'src/host/index.ts'),
  external: (id) =>
    id.startsWith('node:') ||
    id.startsWith('@deepseek-ai/') ||
    id === 'cpu-features' ||
    id === 'bufferutil' ||
    id === 'utf-8-validate' ||
    /^(events|crypto|net|tls|http|https|stream|util|zlib|fs|os|path|url|buffer|child_process|dns|assert|string_decoder|timers|module|tty)$/.test(id),
  plugins: [
    tsAndCssPlugin(),
    nodeResolve({
      extensions: ['.ts', '.tsx', '.mjs', '.js', '.cjs', '.json'],
      preferBuiltins: true,
    }),
    commonjs({
      ignoreDynamicRequires: true,
    }),
    json(),
  ],
  onwarn(warning, warn) {
    if (warning.code === 'CIRCULAR_DEPENDENCY' || warning.code === 'THIS_IS_UNDEFINED') return
    warn(warning)
  },
})

await hostBundle.write({
  file: resolve(bundleDir, 'index.js'),
  format: 'es',
  inlineDynamicImports: true,
  banner: [
    "import { createRequire as __dshCreateRequire } from 'node:module';",
    "import { fileURLToPath as __dshFileURLToPath } from 'node:url';",
    "import { dirname as __dshDirname } from 'node:path';",
    'const __filename = __dshFileURLToPath(import.meta.url);',
    'const __dirname = __dshDirname(__filename);',
    'const require = __dshCreateRequire(import.meta.url);',
  ].join('\n'),
})
await hostBundle.close()

// 2. Bundle Client plugin
const clientBundle = await rollup({
  input: resolve(__dirname, 'src/client/index.ts'),
  external: ['react'],
  plugins: [
    tsAndCssPlugin(),
    nodeResolve({
      browser: true,
      extensions: ['.ts', '.tsx', '.mjs', '.js', '.cjs', '.json'],
    }),
    commonjs(),
    json(),
  ],
  onwarn(warning, warn) {
    if (warning.code === 'CIRCULAR_DEPENDENCY' || warning.code === 'THIS_IS_UNDEFINED') return
    warn(warning)
  },
})

const { output } = await clientBundle.generate({
  format: 'cjs',
  exports: 'named',
  inlineDynamicImports: true,
})
await clientBundle.close()

const cjsCode = output[0].code
const wrappedClient = [
  'window.__ModuleLoader__.load({',
  "  id: '@local/dsh-ssh-cockpit',",
  '  factory(require) {',
  '    var module = { exports: {} };',
  '    var exports = module.exports;',
  cjsCode,
  '    return module.exports;',
  '  },',
  '});',
  '',
].join('\n')

writeFileSync(resolve(bundleDir, 'client.js'), wrappedClient, 'utf8')
console.log('Built bundle/index.js and bundle/client.js successfully.')
