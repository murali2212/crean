# Bundled tools

The installer copies this folder into the app. These files are not in git (licences and size). Put them
here before `npm run dist`:

| Path | What | Used by |
|---|---|---|
| `rclone.exe` | rclone for Windows x64 | `electron/drive.cjs`: mounts the cloud drive letter |
| `winfsp.msi` | WinFsp installer | `build/installer.nsh`: installed silently during setup |
| `moonlight/Moonlight.exe` (+ its folder) | Moonlight-qt portable | `electron/stream.cjs`: one stream window per cloud app |

During development the app also finds `rclone.exe` on PATH, and Moonlight in its default install folder.
Set `DESKTOP_RCLONE` or `DESKTOP_MOONLIGHT` to point at other copies.
