interface CommitContext {
  writeFile: (filepath: string, data: string | Record<string, unknown>) => Promise<string>
  exec: (cmd: string) => Promise<{ stdout: string; stderr: string }>
}

export async function commitAndPush(
  ctx: CommitContext,
  filePath: string,
  message: string,
  contents = 'Modification.\n',
): Promise<void> {
  await ctx.writeFile(filePath, contents)
  await ctx.exec(`git add . && git commit -n -m ${JSON.stringify(message)} && git push`)
}
