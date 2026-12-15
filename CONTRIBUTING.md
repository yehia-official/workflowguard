# Contributing

Thanks for considering a contribution to WorkflowGuard.

## Development setup

- Node.js 22 or newer
- npm

```bash
git clone https://github.com/yehia-official/workflowguard.git
cd workflowguard
npm install
npm run check
```

## Pull request guidelines

- Keep changes focused and explain the validation behavior they add or change.
- Add a regression test for every bug fix.
- Prefer fixtures based on exported n8n JSON with secrets removed.
- Do not commit credentials, tokens, personal data, or real customer workflow exports.
- Update the README when CLI flags, diagnostic behavior, or supported Node versions change.
- Keep the runtime dependency-free unless a dependency is essential and justified.

## Reporting a bug

Include the WorkflowGuard version, Node.js version, a minimal sanitized workflow example, the command you ran, and the diagnostic output. Remove credential IDs and any private business data before sharing.
