// Signed Windows installer and auto-updates (plan S1, B6). Build with: npm run dist
// Before building: put the bundled tools in vendor/ (see vendor/README.md) and set the signing
// certificate in CSC_LINK / CSC_KEY_PASSWORD. Without a certificate Windows warns users off the installer.
const brand = require('../../brand/brand.json')

module.exports = {
  appId: 'desktop.cloud-studio', // brand-neutral on purpose: the brand lives only in brand/
  productName: brand.name,
  directories: { output: 'release', buildResources: 'build' },
  files: ['electron/**', 'dist/**', 'package.json', '!electron/*.test.cjs'],
  extraResources: [
    { from: 'vendor', to: 'vendor', filter: ['**/*', '!README.md'] },
    { from: '../../brand', to: 'brand', filter: ['brand.json', 'icon.png', 'icon.ico'] },
  ],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: '../../brand/icon.ico',
    // Updates are only installed when signed by the same publisher as the running app.
    verifyUpdateCodeSignature: true,
  },
  nsis: {
    oneClick: true,
    perMachine: true, // the drive driver (WinFsp) installs for the whole machine
    include: 'build/installer.nsh',
    runAfterFinish: true,
  },
  publish: [{ provider: 'generic', url: process.env.DESKTOP_UPDATE_URL || 'https://updates.invalid/desktop/' }],
}
