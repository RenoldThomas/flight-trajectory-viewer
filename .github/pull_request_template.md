## What and why

<!-- One or two sentences. Link the milestone or issue. -->

## How it was checked

<!-- Commands run and what they showed. Numbers you quote must be measured, not estimated. -->

- [ ] `npm run format:check && npm run lint && npm run typecheck && npm run coverage && npm run build`
- [ ] `npx playwright test` (smoke, keyboard, axe)
- [ ] `cd sim && ruff check src tests scripts && mypy && pytest --cov` (if `sim/` changed)
- [ ] Tried it in the browser (and `npm run desktop` if `electron/` changed)

## Notes for review

<!-- Trade-offs, follow-ups, anything that is not done yet. Docs and README claim only what works. -->

- [ ] No secrets, tokens or `.env` files in the diff
