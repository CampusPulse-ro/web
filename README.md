Filmed in desktop Chrome at 1440 × 900 on production builds: each strip is one click, the numbers are milliseconds after it.

- `before-…`: main. The page dims to 40 % as the panel docks, and jumps: the clicked row leaves the screen.
- `after-…`: no dimming; the clicked row stays at its height. Today keeps its list when two panes become one.
- `…-reduced-motion`: nothing glides, the row still stays.

The panel's own opening (empty for a moment, then its content) is the next issue, #207.
