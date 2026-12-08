# CampusPulse design system

How the app looks and moves, where that is defined, and what the shared components are called. The
design is prototype D (web #58, PR #59): Material 3 Expressive, rebuilt for React and Tailwind, made
the real app's in #80.

## Source of truth

**The code is the design source.** The Penpot file "CampusPulse Design System" drew the earlier look
and is no longer kept in step; nothing is copied from it any more.

| What                          | Where                                                                       | Changed by                                          |
| ----------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------- |
| Tokens (colour, type, shape…) | [`design/tokens.json`](../design/tokens.json)                               | editing it, then `bun run design:tokens`            |
| Tokens as Tailwind `@theme`   | `src/design/tokens.css`                                                     | generated, never by hand (CI checks it)             |
| Motion                        | `src/design/motion.ts` (springs) and `src/design/motion.css` (CSS easings)  | by hand, both together                              |
| The kit's CSS                 | `src/design/components.css` (`cp-*` classes)                                | by hand, only from tokens                           |
| Components                    | `src/components/`                                                           | the person building the screen                      |
| Shapes, haptics, window sizes | `src/design/shapes.ts`, `haptics.ts`, `media.ts`                            | by hand                                             |
| Mobile                        | its own copy of `tokens.json` (mobile `bun run design:tokens` downloads it) | **not yet**: mobile gets its own D adaptation later |

**Mobile:** `tokens.json` changed its names in #80 (M3 roles instead of `page`, `ink`, `accent`…), so
running `bun run design:tokens` in mobile now would break its screens. Mobile keeps its old copy until
its D adaptation, which moves it to these names.

## Rules

- **Style with Tailwind utilities made from the tokens** (`bg-surface-container`,
  `text-on-surface-variant`, `text-body-l`, `rounded-xl`) and the kit's components. Tailwind's own
  palette and radii are switched off (`--color-*: initial`), so `bg-red-500` or `rounded-2xl` simply
  produce nothing. No hex colours and no arbitrary values (`bg-[#123456]`) in components.
- **A new colour, size or shadow is a token** in `design/tokens.json` first, then
  `bun run design:tokens`.
- A colour chosen at run time (a subject's colour) is set inline as a token variable:
  `style={{ background: 'var(--color-subject-3-container)' }}`. The generated block is
  `@theme static`, so every variable exists even when no utility uses it.
- **Motion is springs.** JS animations use `springs` from `motion.ts` with the `m` components of the
  `motion` library (`LazyMotion strict` in `App.tsx`); CSS transitions use the matching
  `ease-*`/`--duration-*` pair from `motion.css`. Spatial springs (position, size, shape) may
  overshoot; effects springs (colour, opacity) never do.
- **Reduced motion is always honoured:** `MotionConfig reducedMotion="user"` drops movement from JS
  animations and `index.css` stops CSS transitions and loops. Components that move something
  themselves check `useReducedMotion()` and fade instead.
- **Dark only** for now (the team's call); a light theme would be a second set of the same token names.
- **Every interactive element** shows the M3 state layer (`cp-state`: 8% hover, 10% focus, 12%
  pressed), a 3 px `secondary` focus ring (`:focus-visible`), and a 48 px touch target.

## Tokens

### Colour

M3 colour roles, dark scheme, generated once with `@material/material-color-utilities` 0.4.0 from our
seed `#4F8CFF` (tonal-spot surfaces, primary at chroma 48 so the brand blue survives, tertiary the
fidelity complement). Every text pair the app uses is at least 4.5:1.

| Tokens (web: `bg-…`, `text-…`)                                             | Used for                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `surface`                                                                  | the page                                                                                   |
| `surface-container-low` · `surface-container` · `-high` · `-highest`       | panes and sheets · list items, the nav bar · fields, dialogs · tonal icon buttons          |
| `on-surface` · `on-surface-variant`                                        | main text · secondary text and icons                                                       |
| `primary` · `on-primary` · `primary-container` · `on-primary-container`    | the main action, links, selection · the FAB, a nudge card                                  |
| `secondary-container` · `on-secondary-container`                           | tonal buttons, the selected nav indicator, the segment thumb                               |
| `error` · `error-container` · `on-error-container`                         | errors, overdue, destructive actions                                                       |
| `success` · `success-container` · `on-success-container`                   | done, connected, saved                                                                     |
| `live` · `live-quiet` · `on-live-quiet`                                    | what is on now or next, **and only that** (tertiary)                                       |
| `outline` · `outline-variant`                                              | control edges · hairlines                                                                  |
| `inverse-surface` · `inverse-on-surface` · `inverse-primary`               | the snackbar                                                                               |
| `scrim`                                                                    | behind modals (40%)                                                                        |
| `subject-1` … `subject-8`, each with `on-`, `-container`, `on-…-container` | a subject's own colour (calendar cells, avatars), M3 custom colours harmonized to the seed |

### Type

The M3 2025 type scale on **Roboto Flex**, bundled from `@fontsource-variable/roboto-flex` with only
the two axes the design uses, weight and width (`wdth.css`). One utility sets size, line height, weight and letter spacing.

| Role (`text-…`)                            | px           | Used for                                                |
| ------------------------------------------ | ------------ | ------------------------------------------------------- |
| `display-l` · `display-m` · `display-s`    | 57 · 45 · 36 | the landing headline, the sign-in panel                 |
| `headline-l` · `headline-m` · `headline-s` | 32 · 28 · 24 | large app bar titles · dialog and sheet titles          |
| `title-l` · `title-m` · `title-s`          | 22 · 16 · 14 | small app bar titles · card titles                      |
| `body-l` · `body-m` · `body-s`             | 16 · 14 · 12 | list headlines and paragraphs · supporting text · hints |
| `label-l` · `label-m` · `label-s`          | 14 · 12 · 11 | buttons, section titles · nav labels                    |

Emphasized = one weight up (`font-semibold`, `font-bold` on titles and labels). `font-narrow` (78%
width) is for codes and short names that must fit a narrow column; `tabular-nums` for times.

### Shape, elevation

| Shape (`rounded-…`) | px       | Used for                                                        |
| ------------------- | -------- | --------------------------------------------------------------- |
| `xs`                | 4        | inner corners of grouped list items, the snackbar               |
| `sm` · `md`         | 8 · 12   | chips, a pressed button · calendar cells, skeletons             |
| `lg` · `lg-inc`     | 16 · 20  | text fields, the FAB · outer corners of a grouped list, banners |
| `xl` · `xl-inc`     | 28 · 32  | sheets, dialogs, panes · big cards                              |
| `xxl` · `full`      | 48 · 999 | — · buttons, segmented control, avatars                         |

Elevation is mostly tonal (a higher surface container). Shadows (`shadow-elevation-1` … `4`) only
where something floats: the segment thumb, a lifted card, the FAB, a card under the pointer.

The **shape library** (`shapes.ts`) holds M3 Expressive's shapes (cookies, clovers, sunny, burst,
pentagon, gem, pill…) sampled so any shape morphs into any other: the logo, a subject's avatar, empty
states and the loading indicator use them.

## Components

All in `src/components/`. Props are the variants.

| Component                                                                 | Variants / props                                                                                                                                   | Notes                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                                  | `variant`: filled, tonal, outlined, text, danger, text-danger · `size`: sm, md, lg · `icon` · `loading`                                            | pill-shaped, corners square off while pressed; `buttonClasses()` styles a `<Link>` the same                                                                                                  |
| `IconButton`                                                              | `icon`, `label` (read out) · `variant`: standard, tonal · `size`: md, lg                                                                           | 40 px, 48 px target                                                                                                                                                                          |
| `Icon`                                                                    | `name`, `size`                                                                                                                                     | Material Symbols Rounded; `…Fill` for a selected destination. Only the icons in use ship: add one from `@material-symbols/svg-400`                                                           |
| `TextField`, `TextArea`                                                   | `label`, `hint`, `error`                                                                                                                           | M3 filled field as a rounded tonal box; error and hint tied to the field                                                                                                                     |
| `Banner`                                                                  | `tone`: info, success, error · `icon` (instead of the tone's) · `action` · `dismissLabel`                                                          | a message in the page; an info banner that needs action (an expired connection) takes `icon="warning"`                                                                                       |
| `Modal` (+ `ModalActions`)                                                | `variant`: dialog (centred), sheet (bottom sheet on the phone, dialog wider), side (bottom sheet on the phone, side sheet wider) · `busy` · `icon` | native `<dialog>`: focus trap, Escape, inert page; focus to `data-autofocus` and back on close; the bottom sheet drags and flings closed                                                     |
| `Segmented`                                                               | `options`, `value`, `small`                                                                                                                        | a radio group with a sliding thumb; arrow keys move the choice                                                                                                                               |
| `Pager`                                                                   | `index`, `pages`                                                                                                                                   | views that slide the way the selection moves (a later option comes in from the right)                                                                                                        |
| `SwitchRow`                                                               | `checked`, `label`, `supporting`, `icon`                                                                                                           | a list row that is one switch                                                                                                                                                                |
| `List`, `ListItem`, `SectionTitle`                                        | `ListItem`: `icon`/`leading`, `headline`, `supporting`, `trailing`, `onClick`/`to`/`href`, `danger`, `wrapTrailing`                                | grouped lists: 2 px gaps, rounded outer corners                                                                                                                                              |
| `TopAppBar`                                                               | `large` (phone), `title`, `subtitle`, `leading`, `actions`                                                                                         | the large title scrolls away under a sticky bar                                                                                                                                              |
| `NavBar`, `NavRail`                                                       | —                                                                                                                                                  | phone bar (Today, Week, Deadlines, Courses, Messages, with its unread `Badge`) · rail on wider windows, the bell and Profile at its foot                                                     |
| `TwoPanes`                                                                | `side`                                                                                                                                             | list-detail on expanded windows (≥ 1024 px)                                                                                                                                                  |
| `ShapeBadge`, `SubjectAvatar`, `LoadingIndicator`                         | shape, size, fill · subject tone · `contained`                                                                                                     | the morphing shape; a subject's identity; M3's loading indicator (for waits someone started)                                                                                                 |
| `Logo`, `Avatar`, `AccountButton`                                         | size                                                                                                                                               | the "cp" cookie · the account's initials · the avatar that opens Profile on the phone                                                                                                        |
| `EmptyState`                                                              | `icon`, `shape`, `title`, `action`                                                                                                                 | what a screen shows when there is nothing (yet)                                                                                                                                              |
| `Skeleton`                                                                | `className`                                                                                                                                        | first loads get a pulsing block, not a spinner                                                                                                                                               |
| `NothingSaved`, `LoadError`, `ListRowsSkeleton` (`LoadStates.tsx`)        | `NothingSaved`: own text, `onRetry` · `LoadError`: `onRetry`, `retrying` · `ListRowsSkeleton`: `label`, `rows`, `height`                           | the one way each state looks (#115): offline with nothing saved (`waitingOffline(query)`, `api/queryState.ts`) · couldn't load and nothing to show · a list on its way, shaped like the list |
| `SavedDataNotice`, `SavedLine`                                            | a query · the line itself                                                                                                                          | saved data on screen and why it isn't fresh (offline, not answering); `CvNotice` uses the same line when it gets `savedAt`                                                                   |
| `Snackbar`                                                                | `useSnackbar()(text, action?)`                                                                                                                     | a short confirmation, with one action (Undo)                                                                                                                                                 |
| `Steps`                                                                   | `step`, `direction`                                                                                                                                | a flow's steps sliding forwards and back (sign-in)                                                                                                                                           |
| `ContainerTransform`, `useShrinkBack`                                     | —                                                                                                                                                  | a page grows out of the element tapped to open it (`rememberOrigin` on the tap); on Back it shrinks into that card again (`data-origin-key`)                                                 |
| `WavyProgress`                                                            | `value`, colours                                                                                                                                   | M3's wavy progress; the wave travels while something is on                                                                                                                                   |
| `LinkUptNudge`, `DueSoon`, `DeadlineRow`, `RoomLocation`, `DeleteAccount` | —                                                                                                                                                  | app pieces built from the kit                                                                                                                                                                |
| `CampusVirtualNotice`, `CampusVirtualSection` (`src/campusVirtual/`)      | `CampusVirtualNotice`: the screen's own `linkUpt` and `connect` lines                                                                              | a Campus Virtual screen's banner when it can't be fed (UPT not linked, not connected, expired) · Profile's section                                                                           |
| `MenuButton`                                                              | `label`, `icon`, `entries` (items, `checked` radio items, headings, separators)                                                                    | M3 menu behind an icon button (⋮), in the top layer (a manual popover): never clipped by a panel, still usable inside a dialog                                                               |
| `LinearProgress`, `DrawnCheck`                                            | `value` (0–1), `label` · `size`                                                                                                                    | M3's flat linear progress (an upload; the wavy one stays for what is live) · D's receipt check, drawn once                                                                                   |

### Timetable (`src/timetable/`)

The timetable's own pieces, on the kit: the data hooks (`api.ts`, the timetable fetched in shared
4-week blocks), the model (`model.ts`: a class's phase, the day's state, free time, overlapping
classes in lanes, each subject's colour and shape) and:

| Component                                   | What                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WeekGrid`, `WeekAgenda`, `SubjectLegend`   | the week as a calendar (overlapping classes side by side, the "now" line, days off) or a list, and which subject and kind is which                                                                                                                                                                                                                          |
| `Cell` (`.cp-cell`, `cells.ts`)             | a calendar cell, prototype D's "raised" style: a course lifted on a shadow with a sheen, a lab, seminar or project flat and tonal, an edge in the subject's colour, each kind's mark. Refined from D's: a past class keeps a hint of its colour, the class on now shades the part already gone, a cell lifts under the pointer and squares off when pressed |
| `DayCard`                                   | Today's card: a shape per state of the day (soon, in class, free, done, day off) that morphs, the minutes rolling inside it, the room's place and directions                                                                                                                                                                                                |
| `ClassRow`, `ClassDetail`, `ClassPanelHost` | a class in a list, in detail (time, room with `RoomLocation`, teacher, Campus Virtual), and where it opens: a bottom sheet on the phone; on wider windows the calendar cell flies into the side panel                                                                                                                                                       |
| `SetupPrompt`                               | the card or banner when the timetable can't show yet (no group, or a group from another semester)                                                                                                                                                                                                                                                           |

**A subject looks the same everywhere** (Week, Today, Deadlines, Courses, panels): `useLooks()` in
`hooks.ts` is the one source. The student's subjects (their group's fixed ones and their choices),
in name order, each get their own colour and shape; anything else (a class from outside that list,
a Campus Virtual course that is no subject of theirs) a look from a hash of its name; faculty pages
are neutral. `useCourseLooks` matches courses against the same list.

Between Today and Week the whole calendar moves to its new place, and the week's title and dates
fly with it (`WeekTitle.tsx`: a copy flies over the page on the spatial spring, so no pane edge
clips it) while Week / Agenda fades in; the way back is the reverse, and reduced motion fades
instead.

### Activities and the workspace (`src/activities/`, `src/workspace/`)

Campus Virtual work opens **where the student is** (UX spec `courses-ux/03`): one view of an activity
in three frames.

| Component                                            | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ActivityView` (`frame`: panel, pane, screen)        | the one view: what it is, when it's due (`DueLine`), where it stands (`AssignmentSummary`; other kinds the "Opens on Campus Virtual" card; an own deadline `OwnDeadlineView`) and D's "When" list, in two columns from 720 px of its own width (container query)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Workspace`, `WorkspaceProvider`, `PanelFrame`       | the app-wide workspace in `AppShell`. Expanded: panels dock as columns at the right (480 px, at least 400; the page keeps 480 and the least recently focused gives way to the shelf, with Undo), stack, float, maximise, minimise to the shelf; the header is the drag handle (snap zones with a preview); ⋮ has every arrangement and a keyboard mode. Medium: one at a time as a side sheet. Phone: a pushed screen (Back closes it)                                                                                                                                                                                                                                                                                                                                                                                                               |
| `layout.ts`, `geometry.ts`                           | the arrangement as plain data (`openRef`, `fit`, `dockBeside`, `stackBelow`, …) and where each panel is on screen; the address holds which are open (`?open=cm:87,deadline:…`), sessionStorage how                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `usePageArea()`                                      | the page area's width beside the dock: pages lay out two panes by it (`wide`), not by the window                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `CvDeadlineRow`, `CourseAvatar`, `CvNotice`          | a Campus Virtual deadline in a list (its course as in Week when the timetable has it) · the course mark · why Campus Virtual can't answer (link UPT, connect, reconnect through `CampusVirtualNotice`; not answering; failed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `SubmissionCard` (`assign/`)                         | handing in (UX spec 05): the limits up front, our own staging area (`StagedList`, `staging.ts`, kept on the device per account by `stagedStore.ts` and restored after a reload: Add files, drop anywhere on the panel, paste, Take a photo on touch; each file checked at once, `checks.ts`), conversions in the browser (`convert.ts`, `offers.ts`: text, code and images to PDF with Roboto embedded, PDFs combined, a .zip; pdf-lib and fflate load only when one runs), "saving is submitting" before the button, `HandInDialog` (names what changes; a second step for what can't be undone), `SendSteps` (upload with a real percentage and Stop, `sendForm` in `api/client.ts`), `Receipt` from Campus Virtual's re-read with Copy receipt (SHA-256 of what was sent). The send runs on in `send.ts` when the panel closes; its chip shows it |
| `MaterialView`                                       | the course's material in the same view (`courses-ux/03`): a page's text, a file's or folder's files (an image shows; each opens or downloads through a short-lived link until the file viewer), a link with where it goes (a YouTube video plays in place); no due line or When list for it (`info.dated`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Intro` (`assign/`)                                  | the activity's intro (HTML sanitised by the API, `.cp-html`; images and file links through short-lived links) and the teacher's files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Comments` (`assign/`)                               | comments to the teacher under a submission (UX spec 05 §5.10): the thread as plain text, a Send named for where it goes (no dialog: the button is the confirmation), a failure keeps the text; one's own deleted from its ⋮ after a question. Asked only after the submission's own read (Campus Virtual makes the submission then)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ForumView`, `DiscussionView`, `Composer` (`forum/`) | a forum (`courses-ux/07`): its kind and rules, New discussion, the discussions (pinned first, "N new", search over what is loaded, Show more) · a discussion's posts, replies one level in, "N new" divider, attachments into the file viewer, edit and delete one's own (delete asks twice) · writing a post: subject and group for a new discussion, attachments within the forum's limits, Post asks first naming where it goes; drafts kept for the page                                                                                                                                                                                                                                                                                                                                                                                         |
| `NewsView` (`forum/`)                                | the `news` / `news:<courseId>` panel: every course's announcements (or one's), filter chips by course, today / this week / earlier, Mark all as read; a post opens its discussion in place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ChoiceView` (`choice/`)                             | a choice or a group choice (lab slots, `courses-ux/03` §3.11–3.12): before it opens, when (to the second in the last minute); open, live (read again every 10 s while shown): options with their places (a flat bar, Full), the student's classes at the same time; the answer as a receipt; Save / Join asks first, twice when it can't be changed; a place taken first is said plainly and the list read again                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Panel refs: `cm:<cmid>` (an activity), `deadline:<id>` (an own deadline), `grades:<courseId>` (a
course's grades, `GradesView`), `file:<fileId>` (a file), `news` / `news:<courseId>` (announcements,
`NewsView`), `discussion:<id>` (a forum discussion), `conv:<id>` / `dm:<userId>` (a conversation)
and `notifications` (the inbox). `usePanelHead` says what a header, shelf chip or phone screen shows. A handed-in file
stays when new ones are added unless the student takes it out (`staging.ts` `removed`, sent as
`keep`).

Motion: a row flies into the panel's header while the panel opens downwards from it (the class
panel's technique), and back when closed with the row on screen; without a row it slides in from
the right; minimising shrinks it into the shelf. The page takes its new width at once and its
content fades back. Reduced motion: fades only.

### Files (`src/files/`)

A Campus Virtual file opens where the student is (UX spec `courses-ux/04`): in the activity view
(a `file:<fileId>` panel, a resource's panel, a folder's files inside its panel), never a new tab.

| Piece                                    | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FileViewer`, `FileBody`, `FileCard`     | the header (type, size, date, Download, Save for offline, "Saved on this device"), then the viewer for the file's kind (`kinds.ts`, by extension first) on the dark canvas; what it can't show yet (PowerPoint, old Word: the converter) is a card with Download                                                                                                                                                                                                                                                         |
| `useFileSource`, `links.ts`              | where a viewer reads from: the device's copy (offline too, saying when it is older), else a short-lived link (PDF, video, audio, big zips stream by ranges) or the whole file read and kept                                                                                                                                                                                                                                                                                                                              |
| `viewers/`                               | `PdfView` (pdf.js with its viewer components, 2 MB ranges, find, zoom, the page remembered; `pdfjs.ts` keeps it and its worker in memory so saved PDFs open offline), `ImageView`, `MediaView` (a new link when one expires, same time), `TextView` (lazy highlight.js, encodings), `MarkdownView` (sanitised), `HtmlFileView` (sandboxed), `SheetView` (CSV, XLSX, ODS read in the browser), `DocxView` (docx-preview), `ArchiveView` (`zip.ts`: the central directory by ranges, entries inflated off the main thread) |
| `device.ts`, `saveJobs.ts`, `SaveButton` | copies in Cache Storage per account: kept when opened (30 days, at most 1 GB or a tenth of the quota) and saved for offline (until removed); a course's files saved in the background; **all removed at sign-out** (`auth/session.ts`)                                                                                                                                                                                                                                                                                   |
| `StorageSection`, `CourseFiles`          | Profile → Storage on this device · the course's ⋮ Save files for offline / Remove saved files, and its progress                                                                                                                                                                                                                                                                                                                                                                                                          |

### Courses (`src/courses/`)

The courses list and a course's page (UX spec `courses-ux/01`, `02`), on the API's
`/me/campus-virtual/courses…` (`api/useCvCourses.ts`).

| Component                                           | What                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CourseCard`, `CourseRow`, `QuietRow`, `FacultyRow` | a course of this semester as D's card (subject shape, at most two chips, staff, next class from the timetable, next thing due), the same as a three-line row (phone, or a page area under 640 px), a course that isn't on now, a faculty page                                                                                    |
| `CourseSearch`                                      | the combobox over every course (debounced, ↑/↓, Enter, Esc, `/` to focus, results grouped by course, "N results" read out); a result opens in place: an activity in a panel, a file through its link, a course, section or label on the course's page (`?section=`, `?at=<cmid>`)                                                |
| `Contents`, `SectionBlock`, `ItemRow`               | the sections as the API arranged them: by part (switcher with counts, part headings in All, "Wrong place?", each section's ⋮ "This section is…", moved with a layout animation and Undo), by week (kind filter chips, This week), or as on Campus Virtual; labels inline, subsections as disclosures, rows per kind (`model.ts`) |
| `UpNext`, `NextClasses`                             | what the course wants now: its class (live, with the wave), the soonest thing due, what's new since the last visit ("3 new since Tuesday", from `lastVisitAt`) · its next three classes                                                                                                                                          |
| `AnnouncementsChip`, `AnnouncementsRow`             | Courses' Announcements button (how many are new) · a course's announcements row above its parts (new count, newest subject); both open the `news` panel                                                                                                                                                                          |
| `SignupsStrip`, `SignupsCard`                       | lab-slot sign-ups and choices open now or opening within 7 days, in any course (Courses) · a course's, within 14 days (its side column, or under the announcements row); where each stands (open with the live dot, when it opens, "You're in …"); each opens its panel                                                          |
| `StaffChips`, `StaffCard` (+ person sheet)          | the staff with their timetable roles and online state; the person sheet reaches them on Campus Virtual (messages, or why not) and lists the student's other courses they teach                                                                                                                                                   |
| `GradesCard`, `GradeList`, `GradesView`             | the four latest grades and See all · every grade by category (numbers in the app's language, percentage, feedback, New, the course total last and quiet) · the `grades:` panel's body                                                                                                                                            |

A course page lays itself out by the page area: two columns from 1100 px, one column with a
Content / Grades switch below, the phone layout under 720 px. The visit is recorded when the
student leaves it. A course Campus Virtual no longer gives shows what CampusPulse kept, read-only.

### Messages and notifications (`src/messages/`, `src/notifications/`)

Campus Virtual's messages (UX spec `courses-ux/08`) on `/me/campus-virtual/conversations…`
(`api/useCvChat.ts`), and CampusPulse's inbox (`courses-ux/09`) on `/me/notifications`
(`api/useNotifications.ts`). Badges come from `/me/campus-virtual/unread`, read every minute while
the tab is visible (no live events yet); a conversation that is open is read again when the count
rises.

| Component                               | What                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MessagesPage`, `ConversationList`      | the Messages destination: search (people, and loaded conversations), All / Unread / Starred, Contact requests (Accept named, Decline asks), Starred (notes to self first), Teaching staff, Groups, Others; two panes on wide windows (`?c=<ref>`, ⋮ Open beside), else a row opens the panel                                           |
| `ConversationView`                      | a conversation in a panel (`conv:<id>`, or `dm:<userId>` before the first message), the pane or a phone screen: Star and Mute with Undo, ⋮ Members / Block / Delete (asks twice); messages by day and run, a New divider, older ones on scrolling up; opening it marks it read on Campus Virtual; can't-write states with their action |
| `MessageComposer`                       | grows to 8 lines, Enter sends (Shift+Enter a new line; on touch the button sends), the Send names the recipient (no dialog), the byte limit near 4096, "Text only." with what Campus Virtual messages can't do; drafts per conversation on this device (`drafts.ts`, removed at sign-out)                                              |
| `PeoplePicker`, `ChatAvatar`            | New: people who share a course, staff first, each saying whether they can be messaged · a person's photo or initials, a group's or notes' mark                                                                                                                                                                                         |
| `NotificationBell`, `NotificationsView` | the bell (rail, phone app bars) with the count, also in the tab's title · the `notifications` panel: Today / This week / Earlier, an item opens its target in place (`targets.ts`) and is read, Mark all as read                                                                                                                       |
| `NotificationSettings`                  | Profile → Notifications: which kinds are pushed to the phone app; the inbox keeps every kind                                                                                                                                                                                                                                           |

The person card (`courses/Staff.tsx`) has Message (the `dm:` panel) and the teacher's work address
with where it came from, else links to the departments' staff pages; staff rows have Message and
Email buttons. Course cards show "N of M handed in" from the API's `counts`.

## Layout

- **Window classes** (`useWindowClass`): compact up to 640 px is the phone (navigation bar, bottom
  sheets, large app bars); medium gets the navigation rail; expanded (from 1024 px) also gets two
  panes where a screen has a list and a detail, when the page area is wide enough beside docked
  panels (`usePageArea().wide`). Cards that sit in panes of different widths use
  container queries (`@container`, `@md:`), not the window width.
- Page gutters are 16 px; wider pages centre a column (Profile 680 px, Deadlines 720 px, Courses
  1180 px) beside the 96 px rail.
- **Pages load on demand** (`pages/loaders.ts`, `pages/lazy.tsx`), all but the first screens
  (landing, sign-in, Today, Campus Virtual's answer), and so does the activity view
  (`ActivityViewLazy`); they are fetched in idle time after start. The shell and the workspace stay
  in the app chunk.
- **Haptics** (`haptic('selection' | 'success')`) on choices and on "it's done"; never on scrolling
  or switching tabs. Only Chrome on Android vibrates; elsewhere it does nothing.
