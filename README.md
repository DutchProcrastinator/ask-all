# ask-all

A userscript that sends one prompt to ChatGPT, Gemini and Claude through their own web pages and shows the answers side by side. No API keys: it uses the sites as you are signed in to them.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Create a new script and paste in `ask-all.user.js`.
3. Sign in to chatgpt.com, gemini.google.com and claude.ai.

## Use

Open one of the three sites, click **Ask all**, type a prompt and press Ctrl+Enter. Sites without an open tab are opened one by one in the foreground, then you are brought back. Each prompt goes into the conversation currently open in that tab.

## Limits

- It depends on the sites' markup. When one changes, fix its selectors in `SITES` at the top of the script.
- Answers are shown as plain text.
- Automating these sites may be against their terms of service. Use it by hand, at your own risk.

## Test

`python3 -m http.server`, then open `/test/mock.html`, a fake chat page for trying the script without an account.

## License

GPL-3.0-or-later
