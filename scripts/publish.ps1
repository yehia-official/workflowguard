$ErrorActionPreference = 'Stop'

$repo = 'yehia-official/workflowguard'
$description = 'Validate n8n workflow exports for structural, security, and reliability issues.'

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw 'GitHub CLI (gh) is required. Install it from https://cli.github.com/ and run: gh auth login'
}

& gh auth status | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'GitHub CLI is not authenticated. Run: gh auth login'
}

if (-not (Test-Path '.git')) {
    & git init --initial-branch=main
    if ($LASTEXITCODE -ne 0) { throw 'git init failed.' }
}

& git add --all
if ($LASTEXITCODE -ne 0) { throw 'git add failed.' }

& git diff --cached --quiet
if ($LASTEXITCODE -eq 0) {
    Write-Host 'No staged changes to commit; continuing with repository creation.'
} else {
    & git commit -m 'feat: initial WorkflowGuard release'
    if ($LASTEXITCODE -ne 0) { throw 'git commit failed. Configure git user.name and user.email, then retry.' }
}

& gh repo create $repo --public --source . --remote origin --push --description $description
if ($LASTEXITCODE -ne 0) {
    throw 'Repository creation or push failed. Check whether the repository already exists and whether your account has permission.'
}

Write-Host ''
Write-Host 'WorkflowGuard source pushed to https://github.com/yehia-official/workflowguard'
Write-Host 'Wait for the repository CI checks to pass before creating the v1 tag.'
