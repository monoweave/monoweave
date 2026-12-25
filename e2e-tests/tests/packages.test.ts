import { describe, expect, it } from 'vitest'

import { commitAndPush } from '#helpers/commit'
import { defaultReleaseConfig } from '#helpers/config'
import { getPublishedManifest, getRegistryVersion } from '#helpers/registry'
import setupProject from '#helpers/setupProject'

describe('Package selection', () => {
  it('versions grouped packages together', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': { version: '1.2.0', raw: { group: 'sdk' } },
          'pkg-2': { version: '1.0.0', raw: { group: 'sdk' }, dependencies: ['pkg-1'] },
          'pkg-3': {},
        },
      ],
      config: {
        ...defaultReleaseConfig,
        packageGroupManifestField: 'group',
      },
    })

    const { run, readFile } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: grouped change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    // pkg-2 is released because it depends on pkg-1; grouping then applies the
    // highest strategy and the largest group base version to both packages.
    expect(changeset['pkg-1'].version).toBe('1.3.0')
    expect(changeset['pkg-2'].version).toBe('1.3.0')
    expect(changeset['pkg-3']).toBeUndefined()
    expect(await getRegistryVersion('pkg-1')).toBe('1.3.0')
    expect(await getRegistryVersion('pkg-2')).toBe('1.3.0')
    expect(await getRegistryVersion('pkg-3')).toBeNull()
  })

  it('skips private packages while still bumping dependents', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-private': { private: true },
          'pkg-1': { dependencies: ['pkg-private'] },
        },
      ],
      config: defaultReleaseConfig,
    })

    const { run, readFile } = testContext
    await commitAndPush(testContext, 'packages/pkg-private/README.md', 'feat: private change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    expect(changeset['pkg-private']).toBeUndefined()
    expect(changeset['pkg-1']).toEqual(
      expect.objectContaining({
        version: '0.0.1',
        strategy: 'patch',
      }),
    )
    expect(await getRegistryVersion('pkg-private')).toBeNull()
    expect(await getRegistryVersion('pkg-1')).toBe('0.0.1')
  })

  it('publishes scoped packages', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          '@acme/pkg-1': {},
          '@acme/pkg-2': { dependencies: ['@acme/pkg-1'] },
        },
      ],
      config: defaultReleaseConfig,
    })

    const { run } = testContext
    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: scoped change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    expect(await getRegistryVersion('@acme/pkg-1')).toBe('0.1.0')
    expect(await getRegistryVersion('@acme/pkg-2')).toBe('0.0.1')
    const published = await getPublishedManifest('@acme/pkg-2', '0.0.1')
    expect(published.dependencies).toEqual(
      expect.objectContaining({
        '@acme/pkg-1': '^0.1.0',
      }),
    )
  })

  it('releases a non-monorepo package from the repository root', async () => {
    await using testContext = await setupProject({
      repository: [
        {},
        {
          root: {
            name: 'standalone-pkg',
            private: false,
            version: '0.0.0',
          },
        },
      ],
      config: defaultReleaseConfig,
    })

    const { run, readFile } = testContext
    await commitAndPush(testContext, 'README.md', 'feat: standalone change')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const changeset = JSON.parse(await readFile('changes.json.tmp'))
    expect(changeset['standalone-pkg']).toEqual(
      expect.objectContaining({
        version: '0.1.0',
        tag: 'standalone-pkg@0.1.0',
      }),
    )
    expect(JSON.parse(await readFile('package.json')).version).toBe('0.1.0')
    expect(await getRegistryVersion('standalone-pkg')).toBe('0.1.0')
  })

  it('ignores files and commits that match ignore patterns', async () => {
    await using testContext = await setupProject({
      repository: [{ 'pkg-1': {} }],
      config: {
        ...defaultReleaseConfig,
        changesetIgnorePatterns: ['**/*.md'],
        commitIgnorePatterns: ['\\[skip-ci\\]'],
      },
    })

    const { run, exec } = testContext

    await commitAndPush(testContext, 'packages/pkg-1/README.md', 'feat: ignored markdown')
    expect((await run()).error).toBeUndefined()
    expect(await getRegistryVersion('pkg-1')).toBeNull()

    await commitAndPush(testContext, 'packages/pkg-1/index.js', 'feat: ignored commit [skip-ci]')
    expect((await run()).error).toBeUndefined()
    expect(await getRegistryVersion('pkg-1')).toBeNull()

    await commitAndPush(testContext, 'packages/pkg-1/index.js', 'feat: published change')
    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    expect(await getRegistryVersion('pkg-1')).toBe('0.1.0')
    await exec('git ls-remote --exit-code --tags origin refs/tags/pkg-1@0.1.0')
  })
})
