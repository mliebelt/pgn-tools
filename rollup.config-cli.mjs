import commonjs from '@rollup/plugin-commonjs'
import resolve from '@rollup/plugin-node-resolve'
import { builtinModules } from 'module'

// Bundles the CLI with all its dependencies into one ESM file, so the binary does not depend on the module format of
// the library build or of the dependencies.
const config = {
    input: './lib/mjs/cli.js',
    output: {
        file: 'lib/cli.mjs',
        format: 'es',
    },
    external: [...builtinModules, ...builtinModules.map(m => `node:${m}`)],
    plugins: [resolve({ preferBuiltins: true }), commonjs()],
}

export default config
