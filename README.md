# Screenshots for #134

Images only; this branch is never merged. Local stack (API main) with the throwaway Moodle on ThorSPB, as the lab's `student-webv1`, 1440 x 900 unless named 390. The after-UPT connect is started the way the auth code starts it (`connect('afterUpt')`); the tab's way to Campus Virtual is answered 204 so the page stays; Moodle's answers are put on the callback route as Moodle would.

- `1-last-step-en`, `-390`, `-ro`, `-en-firefox`: the first time in a browser, the one dialog (Chrome's text, Romanian, Firefox's with its open-with step).
- `2-asked-*`: after "Allow links": what the browser is asking, and Continue.
- `3-connecting`, `-390`: set up before: straight on, "Connecting Campus Virtual…".
- `4-refused-token`, `-390`: Campus Virtual refused the token: back in the app on Profile, the message on top with Connect again.
- `5-wrong-account`, `-390`: another student's token: Sign out of Campus Virtual + Connect again.
- `6-connected`: student-webv1's own token: connected, back on Today.
