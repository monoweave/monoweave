import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const mergedDir = path.resolve('raw-coverage/merged')
const unitCoverageFile = path.join(mergedDir, 'vitest', 'coverage-final.json')
const e2eCoverageDir = path.join(mergedDir, 'vitest-e2es')

async function exists(target) {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

function summarizeIstanbul(coverage) {
  let statements = 0
  let coveredStatements = 0

  for (const fileCoverage of Object.values(coverage)) {
    const statementMap = fileCoverage.s ?? {}
    for (const hits of Object.values(statementMap)) {
      statements += 1
      if (hits > 0) coveredStatements += 1
    }
  }

  const pct = statements === 0 ? 0 : (coveredStatements / statements) * 100
  return { statements, coveredStatements, pct }
}

if (!(await exists(mergedDir))) {
  throw new Error('Missing raw-coverage/merged. Run yarn test:coverage:merge first.')
}

if (await exists(unitCoverageFile)) {
  const coverage = JSON.parse(await readFile(unitCoverageFile, 'utf8'))
  const summary = summarizeIstanbul(coverage)
  console.log(
    `Unit coverage: ${summary.coveredStatements}/${summary.statements} statements (${summary.pct.toFixed(2)}%)`,
  )
} else {
  console.log('Unit coverage: coverage-final.json not found')
}

if (await exists(e2eCoverageDir)) {
  const files = await readdir(e2eCoverageDir)
  console.log(`E2E V8 coverage files: ${files.length}`)
} else {
  console.log('E2E coverage: vitest-e2es directory not found')
}
