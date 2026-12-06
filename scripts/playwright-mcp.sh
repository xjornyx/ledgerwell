#!/bin/sh
# Starts the Playwright MCP server for Claude Code (see .mcp.json).
# In Claude's cloud containers a Chromium is preinstalled under /opt/pw-browsers; use it there.
# Elsewhere the server uses its own browser (run `npx playwright install chromium` once).
set -e
CHROME=$(ls -d /opt/pw-browsers/chromium-*/chrome-linux64/chrome 2>/dev/null | head -n 1 || true)
if [ -n "$CHROME" ]; then
  exec npx -y @playwright/mcp@0.0.86 --headless --isolated --no-sandbox --executable-path "$CHROME" "$@"
fi
exec npx -y @playwright/mcp@0.0.86 --headless --isolated "$@"
