// Individual bash step scripts for kernel tuning.
// Each export is a self-contained snippet run as a separate exec call
// so the user gets a progress update between every step.

export const STEP_XANMOD = `\
set -euo pipefail
ENABLE_XANMOD="\${ENABLE_XANMOD:-1}"
XANMOD_FLAVOR="\${XANMOD_FLAVOR:-lts}"

_detect_virt() {
    command -v systemd-detect-virt >/dev/null 2>&1 \\
        && systemd-detect-virt 2>/dev/null || echo "unknown"
}
_is_container() {
    case "$(_detect_virt)" in
        openvz|lxc|lxc-libvirt|docker|podman|systemd-nspawn|wsl|rkt) return 0;;
        *) return 1;;
    esac
}
_can_install_kernel() {
    [[ "$(uname -m)" == "x86_64" ]] || return 1
    _is_container && return 1
    return 0
}
_psabi_level() {
    local flags lvl=1
    flags=" $(grep -m1 '^flags' /proc/cpuinfo 2>/dev/null | cut -d: -f2) "
    _has() { local x; for x in $1; do [[ "$flags" == *" $x "* ]] || return 1; done; }
    _has "cx16 lahf_lm popcnt sse4_1 sse4_2 ssse3"                      && lvl=2
    [[ $lvl -eq 2 ]] && _has "avx avx2 bmi1 bmi2 f16c fma abm movbe xsave" && lvl=3
    [[ $lvl -eq 3 ]] && _has "avx512f avx512bw avx512cd avx512dq avx512vl"  && lvl=4
    echo "$lvl"
}
_os_codename() {
    local c=""
    [[ -f /etc/os-release ]] && c="$(. /etc/os-release; echo "\${VERSION_CODENAME:-}")"
    [[ -z "$c" ]] && command -v lsb_release >/dev/null 2>&1 \\
        && c="$(lsb_release -sc 2>/dev/null)"
    echo "$c"
}

if [[ "$ENABLE_XANMOD" != "1" ]]; then
    echo "[INFO] XanMod skipped (ENABLE_XANMOD=0)"
elif uname -r | grep -qi xanmod; then
    echo "[INFO] XanMod already active ($(uname -r)) — skipping"
elif ! _can_install_kernel; then
    echo "[WARN] XanMod not supported on $(_detect_virt) — skipping"
else
    keyring=/etc/apt/keyrings/xanmod-archive-keyring.gpg
    list=/etc/apt/sources.list.d/xanmod-release.list
    codename="$(_os_codename)"
    mkdir -p /etc/apt/keyrings
    if ! curl -fsSL https://dl.xanmod.org/archive.key | gpg --dearmor -o "$keyring" 2>/dev/null; then
        echo "[WARN] Could not download XanMod key — skipping"
    else
        chmod 0644 "$keyring"
        echo "deb [signed-by=$keyring] http://deb.xanmod.org \${codename:-releases} main" > "$list"
        apt-get update -qq 2>/dev/null \\
            || { echo "deb [signed-by=$keyring] http://deb.xanmod.org releases main" > "$list"; \\
                 apt-get update -qq 2>/dev/null || true; }
        lvl="$(_psabi_level)"
        pref=""
        [[ "$XANMOD_FLAVOR" == "lts"  ]] && pref="lts-"
        [[ "$XANMOD_FLAVOR" == "edge" ]] && pref="edge-"
        [[ "$XANMOD_FLAVOR" == "rt"   ]] && pref="rt-"
        pkg=""
        case "$lvl" in
            4|3) candidates=("linux-xanmod-\${pref}x64v3" "linux-xanmod-\${pref}x64v2" "linux-xanmod-lts-x64v2");;
            2)   candidates=("linux-xanmod-\${pref}x64v2" "linux-xanmod-lts-x64v2");;
            *)   candidates=("linux-xanmod-lts-x64v1");;
        esac
        for p in "\${candidates[@]}"; do
            if apt-cache show "$p" >/dev/null 2>&1; then
                DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$p" >/dev/null 2>&1 \\
                    && { pkg="$p"; break; }
            fi
        done
        if [[ -n "$pkg" ]]; then
            update-grub >/dev/null 2>&1 || true
            echo "[INFO] XanMod installed: $pkg"
        else
            echo "[WARN] No XanMod package installed — continuing with stock kernel"
        fi
    fi
fi
`;

export const STEP_SYSCTL = `\
set -euo pipefail
modprobe nf_conntrack 2>/dev/null || true
cat > /etc/sysctl.conf <<'__SYSCTL_EOF__'

### IPv6 disable
net.ipv6.conf.all.disable_ipv6         = 1
net.ipv6.conf.default.disable_ipv6     = 1
net.ipv6.conf.lo.disable_ipv6          = 1
net.ipv6.conf.all.forwarding           = 0
net.ipv6.conf.all.accept_ra            = 0
net.ipv6.conf.default.accept_ra        = 0
net.ipv6.conf.all.autoconf             = 0
net.ipv6.conf.default.autoconf         = 0
net.ipv6.conf.all.use_tempaddr         = 2
net.ipv6.conf.default.use_tempaddr     = 2
net.ipv6.conf.all.accept_redirects     = 0
net.ipv6.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_source_route  = 0
net.ipv6.conf.default.accept_source_route = 0

### IPv4 security
net.ipv4.ip_forward                       = 1
net.ipv4.conf.all.forwarding              = 1
net.ipv4.conf.all.send_redirects          = 0
net.ipv4.conf.default.send_redirects      = 0
net.ipv4.conf.all.accept_redirects        = 0
net.ipv4.conf.default.accept_redirects    = 0
net.ipv4.conf.all.secure_redirects        = 0
net.ipv4.conf.all.accept_source_route     = 0
net.ipv4.conf.default.accept_source_route = 0
net.ipv4.conf.all.rp_filter               = 2
net.ipv4.conf.default.rp_filter           = 2
net.ipv4.conf.all.log_martians            = 1
net.ipv4.conf.default.log_martians        = 1

### ICMP
net.ipv4.icmp_echo_ignore_broadcasts        = 1
net.ipv4.icmp_ratelimit                     = 100
net.ipv4.icmp_ratemask                      = 88089
net.ipv4.icmp_ignore_bogus_error_responses  = 1

### TCP
net.ipv4.tcp_syncookies            = 1
net.ipv4.tcp_syn_retries           = 2
net.ipv4.tcp_synack_retries        = 2
net.ipv4.tcp_timestamps            = 1
net.ipv4.tcp_rfc1337               = 1
net.ipv4.tcp_fin_timeout           = 20
net.ipv4.tcp_fastopen              = 3
net.ipv4.tcp_tw_reuse              = 1
net.ipv4.tcp_max_syn_backlog       = 65535
net.ipv4.tcp_max_tw_buckets        = 2000000
net.ipv4.tcp_mtu_probing           = 1
net.ipv4.tcp_no_metrics_save       = 1
net.ipv4.tcp_slow_start_after_idle = 0
net.ipv4.tcp_sack                  = 1
net.ipv4.tcp_fack                  = 1
net.ipv4.tcp_ecn                   = 1
net.ipv4.tcp_window_scaling        = 1
net.ipv4.tcp_notsent_lowat         = 131072
net.ipv4.tcp_min_snd_mss           = 512
net.ipv4.ip_local_port_range       = 10000 65535
net.ipv4.tcp_keepalive_time        = 1200
net.ipv4.tcp_keepalive_intvl       = 30
net.ipv4.tcp_keepalive_probes      = 5

### Buffers
net.ipv4.tcp_rmem     = 4096 87380 67108864
net.ipv4.tcp_wmem     = 4096 65536 67108864
net.ipv4.udp_rmem_min = 16384
net.ipv4.udp_wmem_min = 16384
net.core.somaxconn             = 65535
net.core.netdev_max_backlog    = 250000
net.core.rmem_default          = 2097152
net.core.wmem_default          = 2097152
net.core.rmem_max              = 67108864
net.core.wmem_max              = 67108864
net.core.optmem_max            = 65536
net.core.rps_sock_flow_entries = 32768

### BBR
net.core.default_qdisc          = fq
net.ipv4.tcp_congestion_control = bbr

### Conntrack
net.netfilter.nf_conntrack_max                     = 2000000
net.netfilter.nf_conntrack_buckets                 = 500000
net.netfilter.nf_conntrack_tcp_timeout_established = 7440

### Security
kernel.yama.ptrace_scope  = 1
kernel.randomize_va_space = 2
fs.suid_dumpable          = 0

### Filesystem
fs.file-max                   = 2097152
fs.nr_open                    = 2097152
fs.inotify.max_user_watches   = 524288
fs.inotify.max_user_instances = 8192

### Memory
vm.swappiness             = 10
vm.dirty_ratio            = 10
vm.dirty_background_ratio = 5
vm.overcommit_memory      = 1
vm.max_map_count          = 262144

__SYSCTL_EOF__
sysctl --system
`;

export const STEP_FILE_LIMITS = `\
set -euo pipefail
sed -i '/# === jungle ===/,/# === \\/jungle ===/d' /etc/security/limits.conf
cat >> /etc/security/limits.conf <<'__LIMITS_EOF__'
# === jungle ===
*     soft  nofile  1048576
*     hard  nofile  1048576
*     soft  nproc   1048576
*     hard  nproc   1048576
root  soft  nofile  1048576
root  hard  nofile  1048576
# === /jungle ===
__LIMITS_EOF__

mkdir -p /etc/systemd/system.conf.d /etc/systemd/user.conf.d
cat > /etc/systemd/system.conf.d/jungle-limits.conf <<'__L_EOF__'
[Manager]
DefaultLimitNOFILE=1048576
DefaultLimitNPROC=1048576
__L_EOF__
cp /etc/systemd/system.conf.d/jungle-limits.conf /etc/systemd/user.conf.d/jungle-limits.conf

for pam in common-session common-session-noninteractive; do
    f="/etc/pam.d/$pam"
    [[ -f "$f" ]] && ! grep -q '^session.*pam_limits.so' "$f" \\
        && echo "session required pam_limits.so" >> "$f"
done
`;

export const STEP_RPS_NIC = `\
set -euo pipefail
cat > /usr/local/sbin/jungle-rps-setup <<'__RPS_EOF__'
#!/usr/bin/env bash
set -e
NIC="\${1:-$(ip -o -4 route show default 2>/dev/null | awk '{print $5; exit}')}"
[ -z "$NIC" ] && exit 0
ncpu="$(nproc)"
mask="$(awk -v n="$ncpu" 'BEGIN{
    s=""; while(n>0){ b=(n>=32?32:n); n-=32;
        v=(b>=32?4294967295:(2^b)-1);
        s=(s==""?sprintf("%x",v):sprintf("%x,%s",v,s)); } print (s==""?"0":s) }')"
echo 32768 > /proc/sys/net/core/rps_sock_flow_entries 2>/dev/null || true
for q in /sys/class/net/"$NIC"/queues/rx-*; do
    [ -e "$q/rps_cpus" ]     && echo "$mask" > "$q/rps_cpus"     2>/dev/null || true
    [ -e "$q/rps_flow_cnt" ] && echo 4096    > "$q/rps_flow_cnt" 2>/dev/null || true
done
for q in /sys/class/net/"$NIC"/queues/tx-*; do
    [ -e "$q/xps_cpus" ] && echo "$mask" > "$q/xps_cpus" 2>/dev/null || true
done
__RPS_EOF__
chmod +x /usr/local/sbin/jungle-rps-setup

cat > /etc/systemd/system/jungle-rps.service <<'__RPS_SVC_EOF__'
[Unit]
Description=The Jungle — RPS/RFS/XPS tuning
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/jungle-rps-setup
[Install]
WantedBy=multi-user.target
__RPS_SVC_EOF__
systemctl daemon-reload
systemctl enable --now jungle-rps.service >/dev/null 2>&1 || true

NIC="$(ip -o -4 route show default 2>/dev/null | awk '{print $5; exit}')" || NIC=""
if [[ -n "\${NIC:-}" ]]; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ethtool >/dev/null 2>&1 || true
    cat > /etc/systemd/system/jungle-nic-tune.service <<EOF
[Unit]
Description=The Jungle — NIC tuning ($NIC)
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'ethtool -G $NIC rx 4096 tx 4096 2>/dev/null || true; ethtool -K $NIC gro on gso on tso on 2>/dev/null || true; ip link set $NIC txqueuelen 10000 2>/dev/null || true'
[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable --now jungle-nic-tune.service >/dev/null 2>&1 || true
fi
`;

export const STEP_SYSTEM_SERVICES = `\
set -euo pipefail

cat > /etc/systemd/system/jungle-thp-off.service <<'__THP_EOF__'
[Unit]
Description=The Jungle — disable THP
After=multi-user.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'echo never > /sys/kernel/mm/transparent_hugepage/enabled 2>/dev/null || true; echo never > /sys/kernel/mm/transparent_hugepage/defrag 2>/dev/null || true'
[Install]
WantedBy=multi-user.target
__THP_EOF__

if [[ -d /sys/devices/system/cpu/cpu0/cpufreq ]]; then
    cat > /etc/systemd/system/jungle-cpu-perf.service <<'__CPU_EOF__'
[Unit]
Description=The Jungle — CPU governor performance
After=multi-user.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/sh -c 'for c in /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor; do echo performance > "$c" 2>/dev/null || true; done'
[Install]
WantedBy=multi-user.target
__CPU_EOF__
    systemctl daemon-reload
    systemctl enable --now jungle-cpu-perf.service >/dev/null 2>&1 || true
fi

systemctl daemon-reload
systemctl enable --now jungle-thp-off.service >/dev/null 2>&1 || true
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq irqbalance >/dev/null 2>&1
systemctl enable --now irqbalance >/dev/null 2>&1 || true
`;

export const STEP_SWAP_JOURNALD = `\
set -euo pipefail

if [[ ! -f /swapfile ]] && ! swapon --show | grep -q .; then
    fallocate -l 2G /swapfile 2>/dev/null \\
        || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
    swapon /swapfile
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/jungle-size.conf <<'__J_EOF__'
[Journal]
SystemMaxUse=300M
SystemKeepFree=500M
SystemMaxFileSize=50M
Compress=yes
__J_EOF__
systemctl restart systemd-journald
`;
