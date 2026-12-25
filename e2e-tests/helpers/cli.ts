import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export function resolveCliInvocation(): { command: string; env: Record<string, string> } {
  if (process.env.MONOWEAVE_CLI_PATH) {
    return {
      command: process.env.MONOWEAVE_CLI_PATH,
      env: {},
    }
  }

  const tsx = require.resolve('tsx', {
    paths: [repoRoot, process.cwd()],
  })
  const scriptPath = require.resolve('@monoweave/cli', {
    paths: [repoRoot, process.cwd()],
  })

  return {
    command: `node --import ${JSON.stringify(tsx)} ${JSON.stringify(scriptPath)}`,
    env: {
      TSX_TSCONFIG_PATH: path.join(repoRoot, 'tsconfig.json'),
    },
  }
}
