# Screenshots for web #129 (PWA and performance, issue #128)

- `icon-512.png`, `icon-maskable-512.png`: the app icons (the logo's "cp" on the 12-lobed cookie, letters as paths)
- `390-today-online.png`, `390-today-offline.png`: the preview in Chrome at 390, then reloaded offline: the app and the saved data from the service worker and the app's saved copy
- `1440-update-snackbar.png`: a new build found while the tab is open (a local build of the branch)
- `390-update-notice.png`: the same notice on the preview, after a new preview build was deployed (the profile had the older one installed)
- `390-today-offline.png` (replaced): truly offline (the worker's network cut too), Today from the kept page and the saved data
- `1280-redirect-refused-signin.png`, `1280-redirect-refused-link.png`: the redirect fallback (popup blocked) with a faked "access_denied" from Microsoft carrying MSAL's real state: back on /sign-in and /profile, MSAL's error shown
