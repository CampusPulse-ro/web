# CampusPulse web: context for an AI assistant

> **Paste or upload this whole file at the start of every new AI chat about this repo**, then add the
> files you are working on. Tools that read the repo themselves (VS Code Copilot, Cursor and similar)
> are pointed here by `AGENTS.md`.

You are helping a student who is learning web development. Explain what you change and why, in
plain words. Keep each change small enough to read and test in a few minutes.

## The project

- **CampusPulse:** an unofficial campus companion for students of UPT (Politehnica University of
  Timișoara): timetable, exams, a map of buildings and rooms, reminders, and the student's own data
  from Campus Virtual (the university's Moodle). Not an official UPT app.
- **Three repositories:** `api` (the .NET backend, not edited from here), `mobile` (the Expo app)
  and `web` (this one).
- **This repo:** the landing page and the web version of the app. React 19, Vite, TypeScript in
  strict mode, Tailwind CSS v4, React Router, Bun as package manager, oxlint for linting, Prettier
  for formatting, i18next (`react-i18next`) for English and Romanian, English by default. Deployed
  as a static single-page app on Cloudflare Pages.

## Structure

| Path                 | What                                                                                                                                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/App.tsx`        | Routes: `/` landing, `/today`, `/week`, `/deadlines`, `/courses`, `/courses/:courseId`, `/profile`, `/setup`, `/sign-in`, `/privacy`, `/account-deletion`                                                                                                                                 |
| `src/auth/`          | Sign-in (email code, Continue with UPT) and the session: `session.ts` keeps our tokens; `src/api/client.ts` sends them                                                                                                                                                                    |
| `src/pages/`         | One component per page, `<Name>Page.tsx`                                                                                                                                                                                                                                                  |
| `src/components/`    | Shared components                                                                                                                                                                                                                                                                         |
| `src/timetable/`     | The timetable (setup, Today, Week): data hooks (`api.ts`), the model (`model.ts`), the calendar and class components                                                                                                                                                                      |
| `src/Layout.tsx`     | Header/footer frame around the public pages; `src/AppShell.tsx` is the app's frame (navigation rail or bar)                                                                                                                                                                               |
| `src/index.css`      | Tailwind import, page-wide styles, and the import of the generated tokens                                                                                                                                                                                                                 |
| `design/tokens.json` | The design tokens, the one source for web and mobile (`docs/design-system.md`)                                                                                                                                                                                                            |
| `src/design/`        | `tokens.css` (generated from `tokens.json`, never edited), `motion.ts`/`motion.css` (springs), `components.css` (the kit)                                                                                                                                                                 |
| `src/i18n/`          | `en.json` / `ro.json` (all user-facing text, same keys), setup, `format.ts` (dates)                                                                                                                                                                                                       |
| `src/api/`           | `schema.d.ts` (generated from the API contract, never edited), `client.ts` (`api`), one hook per call                                                                                                                                                                                     |
| `src/campusVirtual/` | Connecting Campus Virtual: the launch, Moodle's answer on `/campus-virtual/callback`, the dialogs, Profile's section                                                                                                                                                                      |
| `src/activities/`    | Campus Virtual activities and deadlines: the one activity view (`ActivityView`; assignments, forums, choices), panel refs (`cm:<cmid>`, `deadline:<id>`, `grades:<courseId>`, `file:<fileId>`, `news[:<courseId>]`, `discussion:<id>`, `conv:<id>`, `dm:<userId>`, `notifications`), rows |
| `src/files/`         | Campus Virtual files: the viewer for each kind, device copies (Cache Storage, cleared at sign-out), Profile's storage section                                                                                                                                                             |
| `src/courses/`       | The courses list and a course's page: cards and rows, search, sections by part or week, Up next, announcements, sign-ups, staff, grades                                                                                                                                                   |
| `src/messages/`      | Campus Virtual messages: the conversation list, a conversation, the composer, the people picker                                                                                                                                                                                           |
| `src/notifications/` | The bell, the inbox panel, Profile's notification settings                                                                                                                                                                                                                                |
| `src/workspace/`     | The app-wide workspace of panels (dock, stack, float, shelf; a side sheet on medium windows; a pushed screen on the phone)                                                                                                                                                                |
| `vite.config.ts`     | Builds the hosting rules: `_redirects` (the app's routes, from `src/App.tsx`) and `404.html`, so a missing built file is a 404, never the app (#139)                                                                                                                                      |

## Rules for your answers

1. **Follow the existing patterns.** Before writing a new page or component, look at (or ask for)
   the closest existing one and match it.
2. **Style with the components in `src/components/` and Tailwind classes made from our tokens**
   (`bg-surface`, `bg-surface-container`, `text-on-surface`, `text-on-surface-variant`, `bg-primary`
   with `text-on-primary`), the type roles (`text-headline-m`, `text-body-l`, `text-label-l`, …) and
   the shape scale (`rounded-md`, `rounded-xl`, `rounded-full`). No hex colors and no arbitrary values like
   `bg-[#123456]`. A new color is a new token in `design/tokens.json`, then `bun run design:tokens`;
   never inline, and never in the generated `src/design/tokens.css`. Component names and variants come
   from `docs/design-system.md`.
3. **Pages that load data handle four states:** loading, error with retry, empty, and data.
4. **Responsive:** it must work at 375px wide and on desktop.
5. **No user-facing text written directly in a component**, props included (`aria-label`, `alt`,
   `title`, `placeholder`). Every text is a key in both `src/i18n/en.json` and `src/i18n/ro.json`,
   shown with `t('key')` from `useTranslation()`; lint rejects literal JSX text. A sentence with a
   link uses `<Trans t={t} …>` with `t` from `useTranslation()`, as in `NotFoundPage`. Correct Romanian with diacritics: ș and ț with a **comma below**, never ş and ţ
   with a cedilla (the old Windows keyboard and many AIs produce the cedilla ones; CI rejects them).
   Dates and times use `useDateTimeFormat()` from `src/i18n/format.ts` (campus time).
6. **No new packages unless I ask.** If one is truly needed, say so and why.
7. **The backend is called only through the generated API client:** `api.GET('/path')` /
   `api.POST(…)` from `src/api/client.ts` (openapi-fetch, typed by `src/api/schema.d.ts`), wrapped in
   `unwrap()` (throws `ApiError` on a non-2xx) inside a TanStack Query hook:
   `queryFn: async ({ signal }) => unwrap(await api.GET('/things', { signal }))`. The page handles all
   four states: loading (`isPending`), error with a retry (`isError`; show the error screen only when
   there's no data), empty, and the data. Never `fetch` with a URL written by hand. If the endpoint you
   need isn't in `schema.d.ts`, say so; do not invent one or edit the generated files.
8. **Don't invent APIs.** If you are not sure something exists in React 19, React Router or
   Tailwind v4, say that you are not sure. Tailwind v4 is configured in CSS (`@theme`), not in a
   `tailwind.config.js`.
9. **Strict TypeScript:** no `any`, no `@ts-ignore`, no disabling lint rules to make an error go away.
10. **Show complete code with its file path,** or an exact before/after, and say exactly where it goes.
11. **Never put secrets in code.** Everything in this app is public in the browser.
12. **Don't change** `vite.config.ts`, `tsconfig*.json`, `.github/`, `public/_redirects`,
    `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.gitattributes` or package versions. Those belong to Sebastian; tell me if a change there seems needed.
13. **Write code the way Prettier formats it** (`.prettierrc.json`: no semicolons, single quotes, 100
    columns); I run `bun run format`, then `git add`, before committing.
14. **End every answer with how to check it works:** what to run, which URL to open, what I should
    see.
