import childProcess from 'child_process'
import http from 'http'
import util from 'util'

const exec = util.promisify(childProcess.exec)

const isUp = (): Promise<void> =>
  new Promise((resolve, reject) => {
    try {
      http
        .get('http://localhost:4873/-/whoami', { timeout: 2000 }, (res) => {
          res.resume()
          if (res.statusCode === 200) {
            return resolve()
          }
          return reject(new Error('Request failed.'))
        })
        .on('error', (err) => {
          reject(err)
        })
    } catch (err) {
      reject(err)
    }
  })

async function waitForRegistry(timeout = 20000): Promise<boolean> {
  console.log('Waiting for registry to start up...')

  const DELAY = 1000
  const startTime = Date.now()
  while (Date.now() - startTime < timeout) {
    try {
      await isUp()
      return true
    } catch {}
    await new Promise((r) => setTimeout(r, DELAY))
  }

  throw new Error(`Registry not started. Timed out after ${Date.now() - startTime} ms.`)
}

export async function isRegistryUp(): Promise<boolean> {
  try {
    await isUp()
    return true
  } catch {
    return false
  }
}

export async function stopRegistry(): Promise<void> {
  try {
    const { stderr } = await exec('yarn workspace @monoweave/e2e-tests test:registry:stop')
    if (stderr) console.error(stderr)
  } catch {
    // Container may already be stopped.
  }
}

export async function startRegistry(): Promise<AsyncDisposable> {
  if (!(await isRegistryUp())) {
    await stopRegistry()
    const { stderr } = await exec('yarn workspace @monoweave/e2e-tests test:registry:start')
    if (stderr) console.error(stderr)
    await waitForRegistry(25000)
  }

  return {
    async [Symbol.asyncDispose]() {
      // The shared registry is stopped by the e2e global teardown.
    },
  }
}

export async function resetRegistry(): Promise<void> {
  if (!(await isRegistryUp())) {
    await startRegistry()
    return
  }

  // docker restart keeps the container filesystem, so published packages would leak
  // across tests unless storage is wiped first.
  await exec(
    'docker exec monoweave-registry sh -c "rm -rf /home/node/storage && mkdir -p /home/node/storage"',
  )
  await exec('docker restart monoweave-registry')
  await waitForRegistry(25000)
}
