#!/bin/sh
# Claude Code status line, ccusage-style. Same script on the Mac and on mows.
# 🤖 model [effort] | 💰 session / today [/ block] | 🔥 $/hr | ⏳ 5h · wk limits (reset) | 🧠 context
# The mows web terminal's composer scrapes this line (web/pages/term/term.mjs t_()): keep "$X session",
# "5h N% · wk N%" and "Nk (N%)" exactly in that shape or its cost / limit ring / context chips go blank.
# Where the mows dashboard runs (its unix socket exists), today / block / quota come from it (cached 60 s);
# elsewhere only Claude Code's stdin JSON is used.

input=$(cat)

# Today's total without the dashboard: each session writes its own cost to a per-day file, then we sum them.
day_dir="$HOME/.claude/statusline-cost/$(date +%Y-%m-%d)"
if [ ! -d "$day_dir" ]; then
  mkdir -p "$day_dir"
  find "$HOME/.claude/statusline-cost" -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} + 2>/dev/null
fi
printf '%s' "$input" | jq -r '"\(.session_id) \(.cost.total_cost_usd // 0)"' | {
  read -r sid cost
  [ -n "$sid" ] && [ "$sid" != null ] && printf '%s' "$cost" > "$day_dir/$sid"
}
today=$(cat "$day_dir"/* 2>/dev/null | awk '{s+=$1} END {printf "%.2f", s}')

# mows dashboard usage (accts/quota)
dash=
sock=/run/claude-dash/dash.sock
if [ -S "$sock" ]; then
  rt=${XDG_RUNTIME_DIR:-/tmp}
  cache="$rt/cc-statusline-sh-$(id -un).json"
  mtime=$(stat -c %Y "$cache" 2>/dev/null || stat -f %m "$cache" 2>/dev/null || echo 0)
  if [ $(( $(date +%s) - mtime )) -lt 60 ]; then
    dash=$(cat "$cache")
  else
    u=$(curl -s -m 0.8 --unix-socket "$sock" http://localhost/api/system 2>/dev/null | jq -c '.usage // empty' 2>/dev/null)
    if [ -n "$u" ]; then printf '%s' "$u" > "$cache.$$" && mv "$cache.$$" "$cache"; dash=$u
    elif [ -f "$cache" ]; then dash=$(cat "$cache"); fi
  fi
fi
[ -n "$dash" ] || dash='{}'
# dashboard account id: <user><profile suffix>  (~/.claude -> alonso, ~/.claude-work -> alonso-work)
cfg=${CLAUDE_CONFIG_DIR:-$HOME/.claude}
acct="$(id -un)$(basename "$cfg" | sed 's/^\.claude//')"

printf '%s' "$input" | jq -r --arg today "$today" --argjson now "$(date +%s)" --argjson dash "$dash" --arg acct "$acct" '
  def c(code): "\u001b[\(code)m\(.)\u001b[0m";
  def money: (. * 100 | round / 100) | tostring | if test("\\.") then (if test("\\.[0-9]$") then . + "0" else . end) else . + ".00" end | "$" + .;
  def pct_color: if . >= 80 then "31" elif . >= 50 then "33" else "32" end;
  def pct: (floor) as $p | "\($p)%" | c($p | pct_color);
  def left: (. - $now) as $s | if $s <= 0 then "now" elif $s >= 3600 then "\($s/3600|floor)h\(($s%3600)/60|floor)m" else "\($s/60|floor)m" end;

  (.cost.total_cost_usd // 0) as $cost
  | ((.cost.total_duration_ms // 0) / 3600000) as $hrs
  | .context_window as $ctx
  | ($ctx.current_usage // {}) as $u
  | (($u.input_tokens // 0) + ($u.cache_creation_input_tokens // 0) + ($u.cache_read_input_tokens // 0)) as $ctx_tokens
  | ($ctx.used_percentage // (if ($ctx.context_window_size // 0) > 0 then 100 * $ctx_tokens / $ctx.context_window_size else null end)) as $ctx_pct
  | (($dash.accts // {})[$acct] // null) as $a
  | (($a.qkey // "") as $qk | ($dash.quota // {}) as $qs | ($qs[$qk] // $qs[($qk | split("/") | last) // ""] // null)) as $q
  | [
      "🤖 " + (.model.display_name // "?" | c("1;36"))
        + (if .effort.level then " " + ("[\(.effort.level)]" | c("35")) else "" end),
      "💰 " + ($cost | money | c("33")) + " session / "
        + ((if $a then ($a.today // 0) else ($today | tonumber) end) | money | c("33")) + " today"
        + (if $a.block then " / " + ($a.block.cost // 0 | money | c("33")) + " block" else "" end),
      (if $hrs > 0.01 then "🔥 " + (($cost / $hrs) | money) + "/hr" else empty end),
      (if .rate_limits.five_hour then
         "⏳ 5h " + (.rate_limits.five_hour.used_percentage | pct)
         + (if .rate_limits.seven_day then " · wk " + (.rate_limits.seven_day.used_percentage | pct) else "" end)
         + " (" + (.rate_limits.five_hour.resets_at | left) + " left)"
       elif $q and $q.h5 != null then
         "⏳ 5h " + ($q.h5 | pct) + " · wk " + ($q.wk // 0 | pct)
       else empty end),
      (if $ctx_pct != null then "🧠 \($ctx_tokens / 1000 | floor)k (" + ($ctx_pct | pct) + ")" else empty end)
    ]
  | join(" | " | c("2"))
'
