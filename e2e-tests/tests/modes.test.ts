import { RegistryMode } from '@monoweave/types'
import { describe, expect, it } from 'vitest'

import { commitAndPush } from '#helpers/commit'
import { defaultReleaseConfig } from '#helpers/config'
import { getDistTag, getRegistryVersion } from '#helpers/registry'
import setupProject from '#helpers/setupProject'

describe('Release modes', () => {
  it('writes a changeset in dry-run mode without publishing or tagging', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: {
        ...defaultReleaseConfig,
        dryRun: true,
        forceWriteChangeFiles: true,
      },
    })

    const { run, readFile, exec } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: dry run change')

    const { error } = await run(['--dry-run'])
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    expect(changeset).toEqual({
      'pkg-1': expect.objectContaining({
        version: '0.1.0',
        tag: 'pkg-1@0.1.0',
        strategy: 'minor',
      }),
    })
    expect(await readFile('changelog.md')).toContain('dry run change')
    expect(await getRegistryVersion('pkg-1')).toBeNull()
    await expect(
      exec('git ls-remote --exit-code --tags origin refs/tags/pkg-1@0.1.0'),
    ).rejects.toThrow()
  })

  it('restores package.json versions when persistVersions is false', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: {
        ...defaultReleaseConfig,
        persistVersions: false,
      },
    })

    const { run, readFile, exec } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: persist versions off')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    expect(JSON.parse(await readFile('packages/pkg-1/package.json')).version).toBe('0.0.0')
    expect(
      JSON.parse(
        (await exec('git cat-file blob origin/main:packages/pkg-1/package.json')).stdout.toString(),
      ).version,
    ).toBe('0.0.0')
    expect((await exec('git cat-file blob origin/main:changelog.md')).stdout).toContain(
      'persist versions off',
    )
    await exec('git ls-remote --exit-code --tags origin refs/tags/pkg-1@0.1.0')
    expect(await getRegistryVersion('pkg-1')).toBe('0.1.0')
  })

  it('uses manifest versions and skips the registry when registryMode is manifest', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': { version: '3.1.0' } }],
      config: {
        ...defaultReleaseConfig,
        registryMode: RegistryMode.Manifest,
      },
    })

    const { run, readFile } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: manifest mode')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    expect(changeset['pkg-1']).toEqual(
      expect.objectContaining({
        version: '3.2.0',
        previousVersion: '3.1.0',
      }),
    )
    expect(JSON.parse(await readFile('packages/pkg-1/package.json')).version).toBe('3.2.0')
    expect(await getRegistryVersion('pkg-1')).toBeNull()
  })

  it('publishes from committed version files in manual mode', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': {},
          'pkg-2': { dependencies: ['pkg-1'] },
        },
      ],
      config: {
        ...defaultReleaseConfig,
        conventionalChangelogConfig: false,
      },
    })

    const { run, readFile, writeFile, exec } = testContext
    await writeFile(
      '.monoweave/release.md',
      ['---', '"pkg-1": minor', '---', 'Manual release notes'].join('\n'),
    )
    await exec('git add . && git commit -n -m "chore: add version file" && git push')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    expect(changeset).toEqual({
      'pkg-1': expect.objectContaining({
        version: '0.1.0',
        strategy: 'minor',
        changelog: expect.stringContaining('Manual release notes'),
      }),
      'pkg-2': expect.objectContaining({
        version: '0.0.1',
        strategy: 'patch',
      }),
    })
    expect(await getRegistryVersion('pkg-1')).toBe('0.1.0')
    expect(await getRegistryVersion('pkg-2')).toBe('0.0.1')
    await expect(readFile('.monoweave/release.md')).rejects.toThrow()
  })

  it('publishes prerelease versions under the configured dist-tag', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: {
        ...defaultReleaseConfig,
        prereleaseId: 'alpha',
        prereleaseNPMTag: 'next',
      },
    })

    const { run } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: first stable')
    expect((await run()).error).toBeUndefined()

    await testContext.exec('git checkout -b next')
    await testContext.exec('git push --set-upstream origin next')
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: prerelease change')

    const { error } = await run(['--prerelease'])
    if (error) console.error(error)
    expect(error).toBeUndefined()

    expect(await getDistTag('pkg-1', 'latest')).toBe('0.1.0')
    expect(await getDistTag('pkg-1', 'next')).toBe('0.2.0-alpha.0')
  })
})
