# Handoff

## Completed
- New userscript `ask-all.user.js` (v0.1.7), mock test `test/mock.html`, README, LICENSE and project docs.
- Selectors: ChatGPT and Gemini checked with a real message; Claude input/send seen live, answer element taken from DevTools output.

## Current state
- Passes on the mock page. The latest version has not been run on the real sites.
- Last real runs (older versions): Gemini replied, ChatGPT gave no response, Claude could not type, then stuck waiting for the answer. Fixes unconfirmed.
- Background tabs did not load until viewed; new tabs now open in the foreground.
- Stop selectors unverified, so a long answer may be marked done early.
- Claude column may include extra text (thinking summary, buttons).
- Committed and pushed to the public GitHub repo `ask-all` (`main`).

## Next step
Run v0.1.7 in Tampermonkey with all three sites and fix what fails: `ask-all.user.js`, `test/mock.html`.

## CI
- `.github/workflows/test.yml` checks userscript syntax and `@version` through `DutchProcrastinator/workflows` (`userscript-check.yml@v1`).
