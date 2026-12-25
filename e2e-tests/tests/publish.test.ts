import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { commitAndPush } from '#helpers/commit'
import { defaultReleaseConfig } from '#helpers/config'
import { stopRegistry } from '#helpers/docker'
import {
  downloadPublishedTarball,
  getPublishedManifest,
  getRegistryVersion,
  listTarballFiles,
  readTarballFile,
} from '#helpers/registry'
import setupProject from '#helpers/setupProject'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('Publish pipeline', () => {
  it('runs lifecycle scripts and includes packed files in the published tarball', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': {
            scripts: {
              prepublish: "node -e \"require('fs').writeFileSync('.prepublish.e2e', '1')\"",
              prepare: "node -e \"require('fs').writeFileSync('.prepare.e2e', '1')\"",
              prepublishOnly: "node -e \"require('fs').writeFileSync('.prepublishOnly.e2e', '1')\"",
              prepack: "node -e \"require('fs').writeFileSync('.prepack.e2e', '1')\"",
              postpack: "node -e \"require('fs').writeFileSync('.postpack.e2e', '1')\"",
              postpublish: "node -e \"require('fs').writeFileSync('.postpublish.e2e', '1')\"",
            },
          },
        },
        { nodeLinker: 'node-modules' },
      ],
      config: defaultReleaseConfig,
    })

    const { run, readFile } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: lifecycle change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    for (const marker of [
      '.prepublish.e2e',
      '.prepare.e2e',
      '.prepublishOnly.e2e',
      '.prepack.e2e',
      '.postpack.e2e',
      '.postpublish.e2e',
    ]) {
      expect(await readFile(`packages/pkg-1/${marker}`)).toBe('1')
    }

    const tarballPath = await downloadPublishedTarball('pkg-1', '0.1.0', testContext.cwd)
    const files = await listTarballFiles(tarballPath, testContext.cwd)
    expect(files).toEqual(expect.arrayContaining(['package/package.json', 'package/README.md']))

    const packedManifest = JSON.parse(
      await readTarballFile(tarballPath, 'package/package.json', testContext.cwd),
    )
    expect(packedManifest.version).toBe('0.1.0')
  })

  it('rewrites workspace protocol ranges in the published manifest', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': {},
          'pkg-2': { dependencies: [['pkg-1', 'workspace:*']] },
        },
      ],
      config: defaultReleaseConfig,
    })

    const { run } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: workspace protocol')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const published = await getPublishedManifest('pkg-2', '0.0.1')
    expect(published.dependencies).toEqual(
      expect.objectContaining({
        'pkg-1': '^0.1.0',
      }),
    )
  })

  it('publishes using publishConfig.registry when no monoweave registryUrl is set', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': {
            raw: {
              publishConfig: {
                registry: 'http://localhost:4873',
                access: 'public',
              },
            },
          },
        },
      ],
      config: {
        ...defaultReleaseConfig,
        registryUrl: undefined,
      },
    })

    const { run } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: publishConfig registry')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    expect(await getRegistryVersion('pkg-1')).toBe('0.1.0')
  })

  it('runs local plugins after a successful release', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: {
        ...defaultReleaseConfig,
        plugins: ['./release.plugin.cjs'],
      },
    })

    const { run, readFile, overwriteFile, exec } = testContext
    await overwriteFile(
      'release.plugin.cjs',
      `
        const fs = require('fs');
        const path = require('path');
        module.exports = ({ onReleaseAvailable }) => {
          onReleaseAvailable.tapPromise('E2EPlugin', async (_context, config, changeset) => {
            fs.writeFileSync(path.resolve(config.cwd, 'plugin-executed.json'), JSON.stringify(changeset));
          });
        };
      `,
    )
    await exec('git add . && git commit -n -m "chore: add plugin" && git push')
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: plugin change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const pluginChangeset = JSON.parse(await readFile('plugin-executed.json'))
    expect(pluginChangeset['pkg-1'].version).toBe('0.1.0')
  })

  it('warns and continues when the GitHub plugin has no token', async () => {
    const previousGitHubToken = process.env.GITHUB_TOKEN
    const previousGhToken = process.env.GH_TOKEN
    delete process.env.GITHUB_TOKEN
    delete process.env.GH_TOKEN

    try {
      await using testContext = await setupProject({
        repository: [
          {
            'pkg-1': {},
          },
          {
            root: {
              repository: 'https://github.com/monoweave/monoweave.git',
            },
          },
        ],
        config: {
          ...defaultReleaseConfig,
          plugins: [path.join(repoRoot, 'packages/plugin-github/src/index.ts')],
        },
      })

      const { run } = testContext
      await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: github plugin')

      const result = await run()
      if (result.error) console.error(result.error)
      expect(result.error).toBeUndefined()
      expect(`${result.stdout ?? ''}${result.stderr ?? ''}`).toContain(
        'Missing GitHub Personal Access Token',
      )
      expect(await getRegistryVersion('pkg-1')).toBe('0.1.0')
    } finally {
      if (previousGitHubToken === undefined) delete process.env.GITHUB_TOKEN
      else process.env.GITHUB_TOKEN = previousGitHubToken
      if (previousGhToken === undefined) delete process.env.GH_TOKEN
      else process.env.GH_TOKEN = previousGhToken
    }
  })

  it('does not push git tags when publishing fails', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: defaultReleaseConfig,
    })

    const { run, exec } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: failed publish')

    await stopRegistry()
    const { error } = await run()
    expect(error).toBeDefined()
    await expect(
      exec('git ls-remote --exit-code --tags origin refs/tags/pkg-1@0.1.0'),
    ).rejects.toThrow()
  })
})
