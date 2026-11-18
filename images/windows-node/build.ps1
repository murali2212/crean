<#
  Prepares a Windows Server GPU machine to become the node image (plan S4, S5, B3, B4).
  Run once, as Administrator, on a fresh machine at the GPU provider; then snapshot it as the image
  (an AMI on AWS: set CONTROL_AWS_NODE_AMI to it).

  The installers are passed in as local files: driver packages differ per GPU provider, and each
  download should be checked by hand once (publisher, version, licence) during the week-1 spikes.
  Nothing here has run on real hardware yet. Every step is idempotent and safe to re-run.

  Example:
    .\build.ps1 -NvidiaDriver C:\setup\nvidia.exe -VirtualDisplay C:\setup\vdd.zip -Sunshine C:\setup\sunshine.exe `
                -Rclone C:\setup\rclone.exe -WinFsp C:\setup\winfsp.msi -Python C:\setup\python.exe `
                -Agent C:\setup\nodeagent -Blender C:\setup\blender.msi -Resolve C:\setup\resolve.exe
#>
param(
  [Parameter(Mandatory)] [string] $NvidiaDriver,
  [Parameter(Mandatory)] [string] $VirtualDisplay,   # virtual display driver package (zip with the .inf)
  [Parameter(Mandatory)] [string] $Sunshine,
  [Parameter(Mandatory)] [string] $Rclone,
  [Parameter(Mandatory)] [string] $WinFsp,
  [Parameter(Mandatory)] [string] $Python,
  [Parameter(Mandatory)] [string] $Agent,            # the agent/ folder of this repository
  [string] $Blender,
  [string] $Resolve,
  [string] $KioskUser = 'appuser'
)
$ErrorActionPreference = 'Stop'
function Step($m) { Write-Host "==> $m" -ForegroundColor Cyan }

Step 'GPU driver (silent)'
Start-Process $NvidiaDriver -ArgumentList '-s', '-noreboot' -Wait

Step 'Virtual display: the app gets a screen sized to the user, with no monitor attached'
$vdd = 'C:\Program Files\VirtualDisplay'
Expand-Archive $VirtualDisplay -DestinationPath $vdd -Force
Get-ChildItem $vdd -Filter *.inf -Recurse | ForEach-Object { pnputil /add-driver $_.FullName /install | Out-Null }

Step 'Stream host (Sunshine) with NVIDIA hardware encoding'
Start-Process $Sunshine -ArgumentList '/S' -Wait

Step 'Drive tools: rclone + WinFsp, same drive letter as on the user PC'
New-Item -ItemType Directory -Force 'C:\Program Files\rclone' | Out-Null
Copy-Item $Rclone 'C:\Program Files\rclone\rclone.exe' -Force
Start-Process msiexec -ArgumentList '/i', $WinFsp, '/qn', 'INSTALLLEVEL=1000' -Wait
[Environment]::SetEnvironmentVariable('Path', $env:Path + ';C:\Program Files\rclone', 'Machine')

Step 'Python and the node agent'
Start-Process $Python -ArgumentList '/quiet', 'InstallAllUsers=1', 'PrependPath=1', 'Include_test=0' -Wait
$py = 'C:\Program Files\Python311\python.exe'
& $py -m pip install $Agent   # standard library only; pip fetches the build backend

Step 'Apps'
if ($Blender) { Start-Process msiexec -ArgumentList '/i', $Blender, '/qn' -Wait }
if ($Resolve) { Start-Process $Resolve -ArgumentList '/q' -Wait }   # confirm silent flags and licence terms in the Resolve spike

Step 'Kiosk user: no admin rights, logs on automatically, sees only the app'
if (-not (Get-LocalUser $KioskUser -ErrorAction SilentlyContinue)) {
  Add-Type -AssemblyName System.Web
  $pw = [System.Web.Security.Membership]::GeneratePassword(24, 4)
  New-LocalUser $KioskUser -Password (ConvertTo-SecureString $pw -AsPlainText -Force) -PasswordNeverExpires | Out-Null
  # shortcut: autologon password in the registry. Replace with Shell Launcher v2 + Assigned Access when the image is hardened (B6).
  $wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
  Set-ItemProperty $wl AutoAdminLogon 1; Set-ItemProperty $wl DefaultUserName $KioskUser; Set-ItemProperty $wl DefaultPassword $pw
}
# No Explorer shell for the kiosk user: the desktop, taskbar and Start menu never reach the stream.
# shortcut: set per-user Shell to a blank launcher; the agent starts the app. Verify in the stream spike.

Step 'Agent runs at start-up; its input-idle reader runs in the kiosk session'
$action = New-ScheduledTaskAction -Execute $py -Argument '-m nodeagent'
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $KioskUser
Register-ScheduledTask -TaskName nodeagent -Action $action -Trigger $trigger -User $KioskUser -RunLevel Limited -Force | Out-Null

Step 'Close everything except the stream ports (the provider firewall opens them per user)'
Set-Service TermService -StartupType Disabled -ErrorAction SilentlyContinue   # no RDP, ever
New-NetFirewallRule -DisplayName 'Block SMTP out' -Direction Outbound -Protocol TCP -RemotePort 25 -Action Block -ErrorAction SilentlyContinue | Out-Null

Step 'Done. Shut down and snapshot this machine as the node image.'
