# PR #174: the drag preview shows exactly where the panel lands

Local stack, 1920 × 1080, real mouse drags. Each pair: `-1-dragging` is the preview while the header is held, and `-2-landed` is after release.

- `1-beside`: "Handbook" dragged over the left half of "Lecture 1". The preview is the new column where it lands (480 wide), and "Lecture 1" moves right.
- `2-stack`: dragged over the lower half of the single panel in a column. The preview is the lower half below the divider.
- `3-float`: dragged out of the dock. While dragged, it is already at its floating size, and it stays exactly there.
- `4-dock-right`: dragged to the page's right edge. The preview is the rightmost column.
