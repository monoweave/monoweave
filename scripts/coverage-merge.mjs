import { cp, mkdir, readdir, stat } from 'node:fs/promises'
import path from 'node:path'

const rawCoverageDir = path.resolve('raw-coverage')
const mergedDir = path.join(rawCoverageDir, 'merged')

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

async function copyIfPresent(source, destination) {
  if (!(await exists(source))) {
    return false
  }
  await mkdir(path.dirname(destination), { recursive: true })
  await cp(source, destination, { recursive: true })
  return true
}

await mkdir(mergedDir, { recursive: true })

const copiedUnit = await copyIfPresent(
  path.join(rawCoverageDir, 'vitest'),
  path.join(mergedDir, 'vitest'),
)
const copiedE2E = await copyIfPresent(
  path.join(rawCoverageDir, 'vitest-e2es'),
  path.join(mergedDir, 'vitest-e2es'),
)

if (!copiedUnit && !copiedE2E) {
  throw new Error('No coverage artifacts found in raw-coverage/. Run unit and e2e tests first.')
}

const mergedEntries = await readdir(mergedDir)
console.log(`Merged coverage artifacts: ${mergedEntries.join(', ')}`)
