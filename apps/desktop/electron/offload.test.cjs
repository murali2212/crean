// Run with: npx electron electron/offload.test.cjs
// Proves the Move-to-cloud rule against the real Recycle Bin: matching hash -> trashed, wrong hash -> untouched.
const { app, shell } = require('electron')
const assert = require('assert')
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { verifyAndTrash } = require('./offload.cjs')

app.whenReady().then(async () => {
  let code = 0
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offload-'))
    const keep = path.join(dir, 'changed-during-upload.txt')
    const move = path.join(dir, 'safe-to-move.txt')
    fs.writeFileSync(keep, 'local bytes')
    fs.writeFileSync(move, 'same bytes')
    const hash = crypto.createHash('sha256').update('same bytes').digest('hex')

    const refused = await verifyAndTrash(keep, hash, shell.trashItem)
    assert.strictEqual(refused.ok, false)
    assert.ok(fs.existsSync(keep), 'a file whose cloud copy differs must stay on disk')

    const moved = await verifyAndTrash(move, hash, shell.trashItem)
    assert.deepStrictEqual(moved, { ok: true })
    assert.ok(!fs.existsSync(move), 'a verified file leaves its folder for the Recycle Bin')

    assert.strictEqual((await verifyAndTrash('', hash, shell.trashItem)).ok, false)
    console.log('offload: 3 checks passed')
  } catch (e) {
    console.error('offload test FAILED:', e.message)
    code = 1
  }
  app.exit(code)
})
