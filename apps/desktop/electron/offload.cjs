// "Move to cloud": free local space only after proving the cloud copy is identical.
const crypto = require('crypto')
const fs = require('fs')

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject)
  })
}

/**
 * Re-hash the local file and compare it with the hash the server computed while storing the upload.
 * Only on a match is the original sent to the Recycle Bin. `trash` is Electron's shell.trashItem.
 * This function never deletes anything permanently.
 */
async function verifyAndTrash(file, cloudSha256, trash) {
  try {
    if (!file) return { ok: false, error: 'the file path is not available' }
    if ((await sha256(file)) !== cloudSha256) return { ok: false, error: 'the file changed during upload' }
    await trash(file)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

module.exports = { verifyAndTrash }
