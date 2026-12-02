#!/bin/bash
# Controlled latency/throughput comparison: loopback Nitro vs the full
# TLS + Apache + ModSecurity path (preview cookie). Run as root. Light load only.
set -uo pipefail
HOST=binzomahcosmetics.com; IP=92.205.109.37
tok=$(sed -n 's/^Define BINZ_PREVIEW_TOKEN \([0-9a-f]\{64\}\)$/\1/p' /etc/binzomah/apache/site-mode.conf)
W=$(mktemp -d); trap 'rm -rf -- "$W"' EXIT
printf 'cookie = "binz_preview=%s"\n' "$tok" > "$W/ck.cfg"
A=(--resolve "$HOST:443:$IP" -K "$W/ck.cfg")
pct() { sort -n | awk '{a[NR]=$1} END {printf "p50=%.1fms p95=%.1fms p99=%.1fms", a[int(NR*0.50)]*1000, a[int(NR*0.95)]*1000, a[int(NR*0.99)]*1000}'; }
cpu_total() { awk '/^cpu / {print $2+$3+$4+$5+$6+$7+$8}' /proc/stat; }
cpu_busy() { awk '/^cpu / {print $2+$3+$4+$7+$8}' /proc/stat; }

echo '== WAF still blocks attacks on proxied paths'
for q in "/en?q=%3Cscript%3Ealert(1)%3C/script%3E" "/en?id=1%27%20OR%20%271%27=%271" "/en?f=../../../../etc/passwd" "/api/content?x=%3Bcat%20/etc/passwd"; do
  printf '   %-48s %s\n' "$q" "$(curl -s -o /dev/null -w '%{http_code}' "${A[@]}" "https://$HOST$q")"
done

echo '== sequential latency, 200 requests each'
for p in /en /ar /api/content /_nuxt/DOMijkIz.js; do
  d=$(for i in $(seq 1 200); do curl -s -o /dev/null -w '%{time_total}\n' "http://127.0.0.1:3100$p"; done | pct)
  a=$(for i in $(seq 1 200); do curl -s -o /dev/null -w '%{time_total}\n' "${A[@]}" -H 'Accept-Encoding: br' "https://$HOST$p"; done | pct)
  printf '   %-22s direct  %s\n   %-22s apache  %s\n' "$p" "$d" "" "$a"
done

echo '== keep-alive reuse over HTTP/2 (100 requests on one connection)'
urls=(); for i in $(seq 1 100); do urls+=(-o /dev/null "https://$HOST/en"); done
t0=$(date +%s%N); curl -s --http2 "${A[@]}" "${urls[@]}" -w '%{time_total}\n' > "$W/ka.txt"; t1=$(date +%s%N)
echo "   $(pct < "$W/ka.txt") total=$(( (t1 - t0) / 1000000 ))ms"

echo '== concurrent load: 600 x /en via Apache at 10 concurrent'
s0=$(systemctl show binzomah-corporate -p CPUUsageNSec --value); h0=$(systemctl show httpd -p CPUUsageNSec --value 2>/dev/null || echo 0)
b0=$(cpu_busy); T0=$(cpu_total); t0=$(date +%s%N)
seq 1 600 | xargs -P 10 -I{} curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "${A[@]}" -H 'Accept-Encoding: br' "https://$HOST/en" > "$W/load.txt"
t1=$(date +%s%N); b1=$(cpu_busy); T1=$(cpu_total)
s1=$(systemctl show binzomah-corporate -p CPUUsageNSec --value); h1=$(systemctl show httpd -p CPUUsageNSec --value 2>/dev/null || echo 0)
ms=$(( (t1 - t0) / 1000000 ))
echo "   status: $(cut -d' ' -f1 "$W/load.txt" | sort | uniq -c | tr -s ' ' | tr '\n' ';')"
echo "   errors: $(grep -vc '^200 ' "$W/load.txt") / 600"
echo "   latency: $(cut -d' ' -f2 "$W/load.txt" | pct)"
echo "   throughput: $(( 600 * 1000 / ms )) req/s over ${ms}ms"
echo "   cpu: node=$(( (s1 - s0) / 1000000 ))ms httpd=$(( (h1 - h0) / 1000000 ))ms host-busy=$(( 100 * (b1 - b0) / (T1 - T0) ))% of 4 vCPU"
echo "   node memory peak: $(( $(systemctl show binzomah-corporate -p MemoryPeak --value) / 1048576 ))MiB, now $(( $(systemctl show binzomah-corporate -p MemoryCurrent --value) / 1048576 ))MiB"
echo "   httpd memory: $(( $(systemctl show httpd -p MemoryCurrent --value 2>/dev/null || echo 0) / 1048576 ))MiB"
echo "   host: load $(cut -d' ' -f1-3 /proc/loadavg); $(free -m | awk '/Mem/ {print $7}')MiB available"

echo '== compression and caching through Apache'
for enc in br gzip identity; do
  printf '   /en %-8s %s\n' "$enc" "$(curl -s -o /dev/null -w '%{size_download} bytes, content-encoding=%header{content-encoding}' "${A[@]}" -H "Accept-Encoding: $enc" "https://$HOST/en")"
done
printf '   asset: %s\n' "$(curl -sI "${A[@]}" "https://$HOST/_nuxt/DOMijkIz.js" | tr -d '\r' | grep -iE '^(cache-control|content-encoding)' | tr '\n' ' ')"
printf '   html:  %s\n' "$(curl -sI "${A[@]}" "https://$HOST/en" | tr -d '\r' | grep -iE '^cache-control' | tr '\n' ' ')"
