# Instructions

Cold start: read HANDOFF.md, TASKS.md and DECISIONS.md before exploring the code.

## Rules

- Bump `@version` on every userscript change.
- Site selectors live only in `SITES` at the top of `ask-all.user.js`. Do not select on translated `aria-label` text; use test IDs, roles or structure.
- Build DOM with `createElement`/`textContent`, never `innerHTML` (Gemini enforces Trusted Types).
- Replace the message box contents with `getSelection().selectAllChildren()`; `execCommand('selectAll')` fails on Gemini.
- Never send unless the box holds exactly the prompt.

## Test

`node --check ask-all.user.js`, then `python3 -m http.server` and open `/test/mock.html`. The mock does not prove the real sites work.
