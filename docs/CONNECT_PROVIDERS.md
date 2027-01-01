# Connecting the real providers

Everything below runs on mocks today. Each provider sits behind one small interface, so switching one on
is setting its keys in `services/control/.env` (never in git) and, where noted, one setting.

| Part | Interface | Mock (today) | Real one, ready to switch on | Switch |
|---|---|---|---|---|
| GPU cloud | `control/providers/base.py` | `providers/mock.py`: simulated machines running the real node agent | `providers/aws.py`: EC2 g4dn/g5 in Mumbai, own firewall per machine | `CONTROL_PROVIDERS=aws`, `CONTROL_AWS_NODE_AMI`, optional `CONTROL_AWS_SUBNET`, `CONTROL_PUBLIC_URL` |
| A machine you own (Ubuntu + NVIDIA, Blender only) | same | — | `providers/owned.py`: borrows the machine per session over SSH, never powers it off. Prepare it once with `images/ubuntu-node/setup.sh` | `CONTROL_PROVIDERS=owned`, `CONTROL_OWNED_HOST` (user@address), `CONTROL_OWNED_SUNSHINE_PASSWORD`, optional `CONTROL_OWNED_SSH_KEY`; `CONTROL_PUBLIC_URL` must be an address the machine can reach, and the control plane must listen on it (`--host 0.0.0.0`) |
| Second GPU cloud (IBEE, E2E…) | same | — | Write `providers/<name>.py` with the 8 methods in `base.py` | add its name to `CONTROL_PROVIDERS` |
| Payments | `control/payments.py` | `MockPayments`: test checkout page, HMAC-signed events | `RazorpayPayments`: Payment Links with UPI, verified webhook | `CONTROL_PAYMENTS=razorpay`, `CONTROL_RAZORPAY_KEY_ID`, `CONTROL_RAZORPAY_KEY_SECRET`, `CONTROL_RAZORPAY_WEBHOOK_SECRET`; webhook URL `<public url>/pay/razorpay/webhook`, event `payment_link.paid` |
| Storage keys | `control/storage_creds.py` | `LocalCreds`: a folder on this PC | `S3StsCreds`: 1-hour AWS keys limited to the user's folder | `CONTROL_S3_BUCKET` (+ AWS keys). The IAM user needs `sts:GetFederationToken` and S3 rights on the bucket |
| Sign-in | `control/auth.py` | `none` (one dev user) or `mock` (real flow, code printed in the server log) | `SupabaseAuth`: email one-time codes | `CONTROL_AUTH=supabase`, `CONTROL_SUPABASE_URL`, `CONTROL_SUPABASE_ANON_KEY`, optional `CONTROL_SUPABASE_JWT_SECRET` |
| Stream host | `agent/nodeagent/windows.py` `SunshineStream` | simulated in the mock cloud | Sunshine's local API takes the one-time PIN | baked into the node image (`images/windows-node/build.ps1`) |
| Stream client | `apps/desktop/electron/stream.cjs` | stand-in app window | Moonlight, paired with the PIN, retitled as the app | put Moonlight in `apps/desktop/vendor/moonlight/` |
| Drive letter | `apps/desktop/electron/drive.cjs` | shows "not installed" without the tools | rclone + WinFsp with the short-lived keys | put `rclone.exe` and `winfsp.msi` in `apps/desktop/vendor/` |
| Node image | `images/windows-node/build.ps1` | — | drivers, virtual display, Sunshine, rclone, agent, apps, kiosk user | run on a fresh GPU machine, snapshot it |
| Installer and updates | `apps/desktop/electron-builder.config.cjs` | dev checkout loads the Vite server | signed NSIS installer, electron-updater | code-signing certificate in `CSC_LINK`, `DESKTOP_UPDATE_URL`, then `npm run dist` |

Still a shortcut, not a provider: the database is SQLite. Moving to Postgres (Supabase Mumbai, with row-level
security) is the next infrastructure step before real users (plan B4, B6).

## Privacy (DPDP Act)

| Part | Setting |
|---|---|
| Breach notices by email | `CONTROL_NOTIFY_FROM` (a verified Amazon SES sender). Without it, emails are only logged |
| Reporting a breach | `CONTROL_ADMIN_TOKEN`, then `POST /admin/breach` with header `x-admin-token`. Notifies users in the app and by email, and writes the Data Protection Board report to `CONTROL_REPORTS` (default `reports/`) |
| Deleting the sign-in account on erasure | `CONTROL_SUPABASE_SERVICE_KEY` (server only) |
| Contact details in the privacy policy | fill the bracketed fields in `brand/brand.json` |
| Answering privacy complaints | `GET /admin/complaints` and `POST /admin/complaints/<ticket>/answer` with `x-admin-token`. The user sees the answer in the app and by email |
| Data stays in India | Keep `AWS_REGION=ap-south-1`. The server logs an error if the drive bucket is set elsewhere. Set the Supabase project to the Mumbai region |
| Inactive accounts | Erased after 3 years without use, with an in-app and email warning 48 hours before (`control/rights.py`) |
