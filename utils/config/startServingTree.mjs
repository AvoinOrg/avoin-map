import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, readFile, readlink } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

export const servingTreePath = '/__avoin_dev/serving-tree'

const git = promisify(execFile)

export const readServingTree = async (cwd) => {
  const options = { cwd, timeout: 5000 }
  const { stdout: revision } = await git('git', [
    'show', '-s', '--format=%H%n%T', 'HEAD',
  ], options)
  const [commit, tree] = revision.trim().split('\n')
  const { stdout: index } = await git('git', [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard',
  ], options)
  const paths = [...new Set(index.split('\0').filter(Boolean))].sort()
  const digest = createHash('sha256')
  for (const path of paths) {
    const file = join(cwd, path)
    const info = await lstat(file).catch((error) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    digest.update(JSON.stringify(path) + '\0')
    if (!info) {
      digest.update('missing\0')
      continue
    }
    const link = info.isSymbolicLink()
    const contents = link ? await readlink(file) : await readFile(file)
    digest.update(link ? 'link\0' : info.mode & 0o111 ? 'executable\0' : 'file\0')
    digest.update(createHash('sha256').update(contents).digest())
  }
  return { commit, tree, worktreeSha256: digest.digest('hex') }
}
