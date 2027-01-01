#!/usr/bin/env bash
# Prepares an Ubuntu machine with an NVIDIA GPU to run Blender sessions for Crean.
# Run once, as the desktop user that is logged in on the machine's screen:  bash setup.sh
# It installs the tools from Ubuntu's own packages, installs the agent, and checks the rest.
set -euo pipefail
USER_NAME="$(id -un)"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "== Ubuntu packages"
sudo apt-get update -y
sudo apt-get install -y python3 ffmpeg rclone fuse3 xprintidle xdotool x11-xserver-utils

echo "== Agent"
sudo install -d -o "$USER_NAME" /opt/crean /mnt/crean /var/cache/crean-drive
sudo install -d -m 700 -o "$USER_NAME" /etc/crean
rm -rf /opt/crean/agent && cp -r "$HERE/../../agent" /opt/crean/agent
sed "s/__USER__/$USER_NAME/g" "$HERE/crean-agent.service" | sudo tee /etc/systemd/system/crean-agent.service > /dev/null
sudo systemctl daemon-reload
# The control plane runs `sudo systemctl restart|stop crean-agent` over SSH; allow exactly that without a password.
echo "$USER_NAME ALL=(root) NOPASSWD: /usr/bin/systemctl restart crean-agent, /usr/bin/systemctl stop crean-agent, /usr/bin/install -d -m 700 -o $USER_NAME /etc/crean" \
  | sudo tee /etc/sudoers.d/crean-agent > /dev/null
sudo chmod 440 /etc/sudoers.d/crean-agent

echo "== Stream ports (Sunshine) open to the local network only"
if command -v ufw > /dev/null; then
  for p in 47984/tcp 47989/tcp 48010/tcp 47998:48000/udp 48010/udp; do sudo ufw allow from 192.168.0.0/16 to any port "${p%/*}" proto "${p#*/}"; done
fi

echo "== Checks"
ok=1
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader || { echo "MISSING: NVIDIA driver (sudo ubuntu-drivers install, then reboot)"; ok=0; }
ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc=size=1280x720:rate=30 -t 1 -c:v h264_nvenc -f null - && echo "GPU video encoder: ok" || { echo "MISSING: NVENC encoder in ffmpeg"; ok=0; }
command -v blender > /dev/null && blender --version | head -1 || { echo "MISSING: Blender 4.2 (install it so 'blender' is on the PATH)"; ok=0; }
command -v sunshine > /dev/null && echo "Sunshine: installed" || { echo "MISSING: Sunshine (the stream host; install the Ubuntu package from its official releases)"; ok=0; }
DISPLAY=:0 xrandr --listmonitors | head -1 || { echo "MISSING: a display on :0 (log in on the machine's screen, or add a virtual display)"; ok=0; }
[ "$ok" = 1 ] && echo "Ready. Tell Claude: setup.sh passed." || echo "Fix the MISSING lines above, then run setup.sh again."
