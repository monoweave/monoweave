import { describe, expect, it } from 'vitest'

import { defaultReleaseConfig } from '#helpers/config'
import { downloadPublishedTarball, getPublishedManifest, readTarballFile } from '#helpers/registry'
import setupProject from '#helpers/setupProject'

// https://github.com/monoweave/monoweave/issues/215
describe('Issue #215', () => {
  it('replaces catalog protocol ranges on publish and preserves them on disk', async () => {
    await using testContext = await setupProject({
      repository: [
        {
          'pkg-1': {
            dependencies: [
              ['pkg-2', 'catalog:'],
              ['pkg-3', 'catalog:utils'],
            ],
          },
          'pkg-2': {},
          'pkg-3': {},
        },
        {
          nodeLinker: 'node-modules',
          catalog: { 'pkg-2': '^0.0.0' },
          catalogs: { utils: { 'pkg-3': '^0.0.0' } },
        },
      ],
      config: defaultReleaseConfig,
    })

    const { run, exec, writeFile } = testContext

    await writeFile('packages/pkg-1/README.md', 'Modification.')
    await exec('git add . && git commit -n -m "feat: some fancy addition" && git push')

    const { error } = await run()
    if (error) console.error(error)
    expect(error).toBeUndefined()

    const pkg1Manifest = JSON.parse(
      (await exec('git cat-file blob origin/main:packages/pkg-1/package.json')).stdout.toString(),
    )
    expect(pkg1Manifest.dependencies).toEqual({
      'pkg-2': 'catalog:',
      'pkg-3': 'catalog:utils',
    })

    const published = await getPublishedManifest('pkg-1', '0.1.0')
    expect(published.dependencies).toEqual({
      'pkg-2': '^0.0.0',
      'pkg-3': '^0.0.0',
    })

    const tarballPath = await downloadPublishedTarball('pkg-1', '0.1.0', testContext.cwd)
    const packedManifest = JSON.parse(
      await readTarballFile(tarballPath, 'package/package.json', testContext.cwd),
    )
    expect(packedManifest.dependencies).toEqual({
      'pkg-2': '^0.0.0',
      'pkg-3': '^0.0.0',
    })
  })
})
