import childProcess from 'child_process'

import { startRegistry, stopRegistry } from './helpers/docker.js'

async function main() {
  process.env.CI = '1'

  // gitUpstreamBranch behaves differently if it detects we're in a GitHub workflow
  delete process.env.GITHUB_ACTION
  delete process.env.GITHUB_REF
  delete process.env.GITHUB_EVENT_NAME
  delete process.env.GITHUB_BASE_REF

  childProcess.execSync('yarn workspace @monoweave/e2e-tests test:registry:build', {
    stdio: 'inherit',
    encoding: 'utf-8',
  })

  await startRegistry()

  return async () => {
    await stopRegistry()
  }
}

export default main
