import { spawnSync } from 'node:child_process'
import { access, cp, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const clientDist = path.join(rootDir, 'client', 'dist')
const serverPublic = path.join(rootDir, 'server', 'public')

function run(command: string, args: string[]): void {
  console.log(`\n[build:prod] $ ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, { cwd: rootDir, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`Command failed with exit code ${result.status}: ${command} ${args.join(' ')}`)
  }
}

async function buildClient(): Promise<void> {
  run('bun', ['run', '--filter', '@music-in-sync/client', 'build'])
}

async function copyClientToServer(): Promise<void> {
  console.log(`\n[build:prod] Copying ${clientDist} -> ${serverPublic}`)
  try {
    await access(path.join(clientDist, 'index.html'))
  } catch {
    throw new Error(`Client build output not found (missing ${path.join(clientDist, 'index.html')})`)
  }
  // Clean first so stale hashed assets from previous builds do not linger.
  await rm(serverPublic, { recursive: true, force: true })
  await cp(clientDist, serverPublic, { recursive: true })
}

function buildServer(): void {
  run('bun', ['run', '--filter', '@music-in-sync/server', 'build'])
}

try {
  await buildClient()
  await copyClientToServer()
  buildServer()
  console.log(
    '\n[build:prod] Done. Start production with: bun run start:prod',
  )
} catch (error) {
  console.error(`\n[build:prod] Failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
