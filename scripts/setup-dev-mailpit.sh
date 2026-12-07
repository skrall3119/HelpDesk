#!/usr/bin/env bash
# Run as the development application owner. No public listeners or outbound relay.
set -euo pipefail
umask 077
test "$(uname -m)" = x86_64
install_dir="$HOME/.local/share/caselantern-mailpit"
mkdir -p "$install_dir" "$HOME/.config/systemd/user"
archive="$install_dir/mailpit-v1.34.1.tar.gz"
curl --fail --silent --show-error --location \
  https://github.com/axllent/mailpit/releases/download/v1.34.1/mailpit-linux-amd64.tar.gz \
  --output "$archive"
printf '%s  %s\n' 018fb5d931f8d3725ea46839622fcb89ab2440a104186c7f410a74ada04895cc "$archive" | sha256sum --check
tar -xzf "$archive" -C "$install_dir" mailpit
chmod 700 "$install_dir/mailpit"
cat > "$HOME/.config/systemd/user/caselantern-mailpit.service" <<'UNIT'
[Unit]
Description=CaseLantern private development mail inbox
After=network.target

[Service]
ExecStart=%h/.local/share/caselantern-mailpit/mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025 --database %h/.local/share/caselantern-mailpit/mailpit.db
Environment=MP_ALLOWED_HOSTS=localhost,127.0.0.1,localhost:8025,127.0.0.1:8025
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now caselantern-mailpit.service
"$install_dir/mailpit" version
echo 'Inbox binds only to 127.0.0.1:8025; SMTP binds only to 127.0.0.1:1025.'
echo 'Use an SSH tunnel for the inbox. Enable user lingering separately for reboot persistence.'
