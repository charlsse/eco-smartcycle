import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'

// Read-only consistent snapshot. Never print credentials or change the source database.
const entries = Object.fromEntries(readFileSync('apps/central-api/.env', 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => {
    const at = line.indexOf('=')
    return [line.slice(0, at), line.slice(at + 1).replace(/^["']|["']$/g, '')]
  }))
if (!entries.RESIDENT_DATABASE || !entries.APP_KEY) throw Error('Existing Central API database and APP_KEY are required')
const directory = resolve('.tools', 'render-private-' + Date.now())
mkdirSync(directory, { recursive: true, mode: 0o700 })
const database = new DatabaseSync(entries.RESIDENT_DATABASE, { readOnly: true })
try {
  if (database.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Database integrity check failed')
  await backup(database, resolve(directory, 'resident.sqlite'))
} finally { database.close() }
writeFileSync(resolve(directory, 'resident-backup.b64'), readFileSync(resolve(directory, 'resident.sqlite')).toString('base64'), { mode: 0o600, flag: 'wx' })
writeFileSync(resolve(directory, 'app-key.txt'), entries.APP_KEY, { mode: 0o600, flag: 'wx' })
const local = Object.fromEntries(readFileSync('apps/local-api/.env', 'utf8').split(/\r?\n/)
  .filter(line => /^[A-Z_]+=/.test(line)).map(line => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).replace(/^["']|["']$/g, '')] }))
const secrets = {
  APP_KEY: entries.APP_KEY,
  KIOSK_DEVICE_ID: local.CENTRAL_DEVICE_ID,
  KIOSK_DEVICE_TOKEN: readFileSync(local.CENTRAL_DEVICE_TOKEN_FILE, 'utf8').trim(),
  TEXTBEE_API_KEY: entries.TEXTBEE_API_KEY || '',
  TEXTBEE_DEVICE_ID: entries.TEXTBEE_DEVICE_ID || '',
  TEXTBEE_ALLOWED_RECIPIENTS: entries.TEXTBEE_ALLOWED_RECIPIENTS || '',
}
writeFileSync(resolve(directory, 'render-private.env'), Object.entries(secrets).map(([key, value]) => key + '=' + (value || '')).join('\n') + '\n', { mode: 0o600, flag: 'wx' })
console.log('Private backup saved in: ' + directory)
console.log('Private Render values: render-private.env in that directory. Fill any missing TextBee values from your provider account.')
console.log('Render: add secret file resident-backup.b64 using that file; set APP_KEY privately from app-key.txt. Never commit these files.')
