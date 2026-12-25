import { exec } from '@monoweave/io'

import { registryAuth, registryUrl } from './config.js'

const authHeader = `Basic ${Buffer.from(`${registryAuth.username}:${registryAuth.password}`).toString('base64')}`

export async function getRegistryPackage(
  packageName: string,
): Promise<Record<string, unknown> | null> {
  const encodedName = packageName.startsWith('@')
    ? `@${encodeURIComponent(packageName.slice(1))}`
    : encodeURIComponent(packageName)

  const response = await fetch(`${registryUrl}/${encodedName}`, {
    headers: {
      authorization: authHeader,
      accept: 'application/json',
    },
  })

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch ${packageName} from registry: ${response.status}`)
  }

  return (await response.json()) as Record<string, unknown>
}

export async function getRegistryVersion(packageName: string): Promise<string | null> {
  return await getDistTag(packageName, 'latest')
}

export async function getDistTag(packageName: string, tag: string): Promise<string | null> {
  const packument = await getRegistryPackage(packageName)
  if (!packument) return null
  const distTags = packument['dist-tags'] as Record<string, string> | undefined
  return distTags?.[tag] ?? null
}

export async function getPublishedManifest(
  packageName: string,
  version?: string,
): Promise<Record<string, unknown>> {
  const packument = await getRegistryPackage(packageName)
  if (!packument) {
    throw new Error(`Package ${packageName} was not published`)
  }

  const resolvedVersion =
    version ?? ((packument['dist-tags'] as Record<string, string> | undefined)?.latest as string)
  const versions = packument.versions as Record<string, Record<string, unknown>>
  const manifest = versions?.[resolvedVersion]
  if (!manifest) {
    throw new Error(`Package ${packageName}@${resolvedVersion} was not published`)
  }
  return manifest
}

export async function downloadPublishedTarball(
  packageName: string,
  version: string,
  cwd: string,
): Promise<string> {
  const manifest = await getPublishedManifest(packageName, version)
  const dist = manifest.dist as { tarball?: string } | undefined
  if (!dist?.tarball) {
    throw new Error(`Missing tarball URL for ${packageName}@${version}`)
  }

  const tarballPath = `${cwd}/${packageName.replace('/', '-')}-${version}.tgz`
  const response = await fetch(dist.tarball, {
    headers: { authorization: authHeader },
  })
  if (!response.ok) {
    throw new Error(`Failed to download tarball for ${packageName}@${version}`)
  }

  const { writeFile } = await import('node:fs/promises')
  await writeFile(tarballPath, Buffer.from(await response.arrayBuffer()))
  return tarballPath
}

export async function listTarballFiles(tarballPath: string, cwd: string): Promise<string[]> {
  const { stdout } = await exec(`tar -tzf ${JSON.stringify(tarballPath)}`, { cwd })
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export async function readTarballFile(
  tarballPath: string,
  filePath: string,
  cwd: string,
): Promise<string> {
  const { stdout } = await exec(
    `tar -xOf ${JSON.stringify(tarballPath)} ${JSON.stringify(filePath)}`,
    { cwd },
  )
  return stdout
}
