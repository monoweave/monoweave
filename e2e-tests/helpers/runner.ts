import fs from 'fs'
import path from 'path'

import { type ExecException, exec } from '@monoweave/io'
import { isNodeError } from '@monoweave/types'

import { resolveCliInvocation } from './cli.js'

export default async function run({ cwd, args = '' }: { cwd: string; args?: string }): Promise<{
  stdout: string | undefined
  stderr: string | undefined
  error?: ExecException | Error
}> {
  const coverageDir = path.resolve(process.cwd(), 'raw-coverage/vitest-e2es')
  await fs.promises.mkdir(coverageDir, { recursive: true })

  const cli = resolveCliInvocation()

  try {
    const env: Record<string, string | undefined> = {
      ...process.env,
      ...cli.env,
      NODE_ENV: 'production',
      NODE_V8_COVERAGE: coverageDir,
    }
    // Unit tests disable monoweave logs globally; e2e needs CLI output for assertions.
    delete env.MONOWEAVE_DISABLE_LOGS

    const { stdout, stderr } = await exec(`${cli.command} ${args}`, {
      cwd,
      env,
    })
    if (process.env.DEBUG?.includes('test:e2e')) {
      if (stdout) console.error(stdout)
      if (stderr) console.error(stderr)
    }
    return { stdout, stderr }
  } catch (err) {
    if (isNodeError<ExecException>(err)) {
      if (process.env.DEBUG?.includes('test:e2e')) {
        if (err.stdout) console.error(err.stdout)
        if (err.stderr) console.error(err.stderr)
      }
      return { error: err, stdout: err?.stdout, stderr: err?.stderr }
    }
    throw new Error('Unexpected error')
  }
}
