import fs from 'fs/promises'
import os from 'os'
import path from 'path'

import { npath } from '@yarnpkg/fslib'

export async function createFile({
  filePath,
  content,
  cwd,
}: {
  filePath: string
  content?: string
  cwd: string
}): Promise<string> {
  const fileContent = content ?? 'some content'
  // Yarn portable paths (`/C:/...`) are not native Windows paths. Node joins them
  // onto the current drive, so a checkout on D: looks for `D:\C:\...`.
  const fullpath = path.join(npath.fromPortablePath(cwd), filePath)
  await fs.mkdir(path.dirname(fullpath), { recursive: true })
  await fs.writeFile(fullpath, fileContent)
  return fullpath
}

export async function createTempDir(): Promise<{ dir: string } & AsyncDisposable> {
  const dir = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'monorepo-'))
  return {
    dir,
    async [Symbol.asyncDispose]() {
      try {
        await fs.rm(dir, { recursive: true, force: true })
      } catch {}
    },
  }
}
