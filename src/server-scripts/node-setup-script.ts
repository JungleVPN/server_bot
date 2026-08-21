// Individual bash step scripts for node setup.
// Each export is a self-contained snippet run as a separate exec call
// so the user gets a progress update between every step.

export const STEP_SAVE_ENV = `\
mkdir -p /etc/profile.d
JUNGLE_ENV=/etc/profile.d/jungle-node.sh
sed -i '/# === jungle-init ===/,/# === \\/jungle-init ===/d' "$JUNGLE_ENV" 2>/dev/null || true
cat >> "$JUNGLE_ENV" <<'__ENV_EOF__'
# === jungle-init ===
export JUNGLE_SSH_PORT="1702"
export JUNGLE_PANEL_IP="144.31.196.234"
export JUNGLE_BESZEL_PORT="45876"
export JUNGLE_NODE_PORT="2222"
export JUNGLE_CADDY_PORT="9443"
# === /jungle-init ===
__ENV_EOF__
`;

export const STEP_APT_UPDATE = `\
set -euo pipefail
wait_for_apt_lock() {
    local waited=0
    while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 \\
       || fuser /var/lib/dpkg/lock >/dev/null 2>&1; do
        sleep 3; waited=$((waited + 3)); [[ $waited -ge 300 ]] && break
    done
}
wait_for_apt_lock
DEBIAN_FRONTEND=noninteractive apt-get update -y
`;

export const STEP_APT_UPGRADE = `\
set -euo pipefail
wait_for_apt_lock() {
    local waited=0
    while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 \\
       || fuser /var/lib/dpkg/lock >/dev/null 2>&1; do
        sleep 3; waited=$((waited + 3)); [[ $waited -ge 300 ]] && break
    done
}
wait_for_apt_lock
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y \\
    -o Dpkg::Options::="--force-confdef" \\
    -o Dpkg::Options::="--force-confold"
`;

export const STEP_INSTALL_PACKAGES = `\
set -euo pipefail
wait_for_apt_lock() {
    local waited=0
    while fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 \\
       || fuser /var/lib/dpkg/lock >/dev/null 2>&1; do
        sleep 3; waited=$((waited + 3)); [[ $waited -ge 300 ]] && break
    done
}
wait_for_apt_lock
DEBIAN_FRONTEND=noninteractive apt-get install -y curl unattended-upgrades ufw
dpkg-reconfigure -f noninteractive unattended-upgrades
`;

export const STEP_SSH_SOCKET = `\
set -euo pipefail
systemctl stop ssh.socket    2>/dev/null || true
systemctl disable ssh.socket 2>/dev/null || true
systemctl enable ssh.service
systemctl restart ssh.service
`;

export const STEP_SSH_HARDEN = `\
set -euo pipefail
SSH_PORT=1702
SSHD_CONFIG=/etc/ssh/sshd_config

# Ubuntu 22.04+ ships /etc/ssh/sshd_config.d/50-cloud-init.conf which sets
# PasswordAuthentication yes. OpenSSH uses the FIRST match, so this file wins
# over anything we write later. Patch or remove it first.
for f in /etc/ssh/sshd_config.d/*.conf; do
    [[ -f "$f" ]] || continue
    sed -i 's/^#\\?PasswordAuthentication[[:space:]].*/PasswordAuthentication no/' "$f"
done

# Patch the main sshd_config — handle commented, uncommented, and spaced variants
sed -i 's/^#\\?Port[[:space:]].*/Port '"$SSH_PORT"'/' "$SSHD_CONFIG"
sed -i 's/^#\\?PasswordAuthentication[[:space:]].*/PasswordAuthentication no/' "$SSHD_CONFIG"

# Append directives if not present at all
grep -qE '^Port[[:space:]]' "$SSHD_CONFIG" || echo "Port $SSH_PORT" >> "$SSHD_CONFIG"
grep -qE '^PasswordAuthentication[[:space:]]' "$SSHD_CONFIG" \\
    || echo "PasswordAuthentication no" >> "$SSHD_CONFIG"

systemctl restart ssh
`;

export const STEP_UFW = `\
set -euo pipefail
SSH_PORT=1702
PANEL_IP="144.31.196.234"
BESZEL_PORT=45876
NODE_PORT=2222
CADDY_PORT=9443
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow "$SSH_PORT/tcp"    comment 'SSH'
ufw allow 80/tcp             comment 'HTTP'
ufw allow 443/tcp            comment 'HTTPS'
ufw allow 443/udp            comment 'HTTPS/UDP'
ufw allow "$CADDY_PORT/tcp"  comment 'Caddy'
ufw allow "$BESZEL_PORT/tcp" comment 'Beszel'
ufw allow from "$PANEL_IP" to any port "$NODE_PORT" proto tcp comment 'Node'
ufw --force enable
`;
