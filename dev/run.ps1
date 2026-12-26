# Runs a command in the Node container, e.g.  ./dev/run.ps1 npm test
docker run --rm -v "$(Split-Path $PSScriptRoot):/app" -v eec_node_modules:/app/node_modules -w /app node:22-slim @args
exit $LASTEXITCODE
