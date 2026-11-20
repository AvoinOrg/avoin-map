import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const {
  O_CREAT,
  O_DIRECTORY,
  O_EXCL,
  O_NOFOLLOW,
  O_NONBLOCK,
  O_RDONLY,
  O_RDWR,
  O_WRONLY,
} = fs.constants
const uid = process.getuid()

const check = (stat, kind, mode) => {
  const matchesKind = kind === 'directory' ? stat.isDirectory() : stat.isFile()
  if (!matchesKind || stat.uid !== uid || (stat.mode & 0o777) !== mode)
    throw new Error(`Unsafe development Chrome admission ${kind}`)
}

const checkParent = (dir) => {
  const stat = fs.lstatSync(dir)
  if (!stat.isDirectory() || stat.uid !== uid || (stat.mode & 0o022) !== 0)
    throw new Error('Unsafe development Chrome admission parent')
}

export const acquireAdmission = ({ root = '.dev', reconcile = false } = {}) => {
  const dir = path.resolve(root, 'dev-chrome-admission')
  checkParent(path.dirname(dir))
  try {
    fs.mkdirSync(dir, { mode: 0o700 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  check(fs.lstatSync(dir), 'directory', 0o700)

  const lockPath = path.join(dir, 'attach.lock')
  const recordPath = path.join(dir, 'ownership.json')
  const fd = fs.openSync(lockPath, O_CREAT | O_NOFOLLOW | O_RDWR, 0o600)
  const syncDir = () => {
    const dirFd = fs.openSync(dir, O_DIRECTORY | O_NOFOLLOW | O_RDONLY)
    try {
      fs.fsyncSync(dirFd)
    } finally {
      fs.closeSync(dirFd)
    }
  }
  try {
    const lock = fs.fstatSync(fd)
    check(lock, 'file', 0o600)
    const named = fs.lstatSync(lockPath)
    if (lock.dev !== named.dev || lock.ino !== named.ino || lock.nlink !== 1)
      throw new Error('Development Chrome admission lock identity changed')
    // flock on the inherited open file description holds until this fd closes.
    const result = spawnSync('flock', ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'pipe', fd],
    })
    if (result.status === 75)
      throw new Error('Development Chrome admission is held')
    if (result.status !== 0)
      throw (
        result.error ??
        new Error(`Unable to lock ${lockPath}: ${result.stderr}`)
      )

    let unresolved
    let recordFd
    try {
      recordFd = fs.openSync(recordPath, O_NOFOLLOW | O_NONBLOCK | O_RDONLY)
      check(fs.fstatSync(recordFd), 'file', 0o600)
      unresolved = JSON.parse(fs.readFileSync(recordFd, 'utf8'))
      if (
        !unresolved ||
        !Array.isArray(unresolved.sessions) ||
        !unresolved.sessions.length
      )
        throw new Error('Invalid development Chrome ownership record')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    } finally {
      if (recordFd !== undefined) fs.closeSync(recordFd)
    }
    if (unresolved && !reconcile)
      throw new Error(`Unresolved development Chrome cleanup in ${recordPath}`)

    return {
      identity: { path: lockPath, device: lock.dev, inode: lock.ino },
      unresolved,
      write(record) {
        if (!record.sessions.length) {
          fs.rmSync(recordPath, { force: true })
          syncDir()
          return
        }
        const temporary = path.join(dir, `ownership-${randomUUID()}.tmp`)
        const out = fs.openSync(
          temporary,
          O_EXCL | O_CREAT | O_WRONLY | O_NOFOLLOW,
          0o600
        )
        try {
          fs.writeFileSync(out, JSON.stringify(record))
          fs.fsyncSync(out)
          fs.renameSync(temporary, recordPath)
          syncDir()
        } finally {
          fs.closeSync(out)
          fs.rmSync(temporary, { force: true })
        }
      },
      close() {
        fs.closeSync(fd)
      },
    }
  } catch (error) {
    fs.closeSync(fd)
    throw error
  }
}
