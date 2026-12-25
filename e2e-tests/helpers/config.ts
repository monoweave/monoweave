import { type MonoweaveConfiguration, type RecursivePartial, RegistryMode } from '@monoweave/types'

import { conventionalChangelogConfig } from './conventionalChangelogConfig.js'

export const registryUrl = 'http://localhost:4873'

export const registryAuth = {
  username: 'test-user',
  password: 'test-password',
}

export const defaultReleaseConfig: RecursivePartial<MonoweaveConfiguration> = {
  access: 'public',
  changelogFilename: 'changelog.md',
  changesetFilename: 'changes.json.tmp',
  dryRun: false,
  autoCommit: true,
  autoCommitMessage: 'chore: release',
  conventionalChangelogConfig,
  git: {
    push: true,
    remote: 'origin',
    tag: true,
  },
  jobs: 1,
  persistVersions: true,
  registryMode: RegistryMode.NPM,
  topological: true,
  topologicalDev: true,
  maxConcurrentReads: 1,
  maxConcurrentWrites: 1,
}
