import { afterEach } from 'vitest'

import { resetRegistry } from './helpers/docker.js'

afterEach(async () => {
  await resetRegistry()
})
