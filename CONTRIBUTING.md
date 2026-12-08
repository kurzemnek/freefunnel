# Contributing to FreeFunnel

Thank you for contributing to **FreeFunnel (MIT)**! Before opening a pull request, read [`AGENTS.md`](./AGENTS.md), [`docs/freefunnel/design-guide.md`](./docs/freefunnel/design-guide.md), and [`docs/freefunnel/customizing-with-ai.md`](./docs/freefunnel/customizing-with-ai.md).

## Ways to Contribute

- Bug fixes across flow compilation, worker execution, Russian/global channel adapters, and mini-landings
- Documentation and agent playbook improvements
- Clean UI polish aligned with `docs/freefunnel/design-guide.md`
- Self-hosted deployment and backup/restore reliability improvements

## AI-Assisted Contributions

AI-assisted development with Claude Code, Cursor, Codex, or Antigravity is first-class in this repo. However, contributors remain responsible for every line submitted — please test locally and verify CI invariants before submitting a PR.

## Local Workflow

1. Fork and clone the repository.
2. Install dependencies: `pnpm install`
3. Run quality checks before opening a PR:
   - `pnpm lint`
   - `pnpm check-types`
   - `pnpm --filter builder i18n:check`
   - `pnpm --filter @chatbotx.io/database db:check-drift`
4. Keep commits focused and provide screenshots for UI changes.

## Security Issues

Do not open public issues for security vulnerabilities. Report them privately to `hello@kurzemnek.ru` (see [`SECURITY.md`](./SECURITY.md)).

## License

By contributing to FreeFunnel, you agree that your contributions will be licensed under the **MIT License**.
