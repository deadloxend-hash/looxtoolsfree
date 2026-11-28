# Photo Studio workspace refresh — 28 November 2026

Refined the existing editor around a larger photo preview and a clearer mobile editing flow. All image processing remains local and uses the existing renderer, undo history and export pipeline. No shared navigation, account, credit, backend or other page code changed. No third-party images, fonts, icons or Picsart assets were introduced.

## Changes

- Obsidian Blue editing accents, calmer canvas background, compact editor header and a redesigned import screen.
- Tools opens an SVG tool picker with crop, adjustments, effects, text, photo/shapes, retouch, resize, drawing, frames and layers.
- A Done action completes a pending crop, ends brush/text interaction and closes the editing tray. Live adjustments retain their individual undo entries.
- Mobile imports close the old tray. The filename row disappears after import, view tools move into a labelled popover, and the main toolbar prioritizes crop, adjustments, filters and text.
- The mobile filter tray is 190px high, with categories above previews, an intensity slider and explicit cancel/apply controls. The redundant main toolbar hides only during filter preview and returns afterward.
- The smaller view footer and filter tray free space for the fitted photo. Notifications no longer cover the filename and expire after 2.6 seconds.
- The test runner keeps its iframe visible so animation-frame-based checks can run without scrolling it back into view.

## Validation

- 5/5 Node geometry/export-dimension tests.
- 46/46 Chrome browser regression checks, including pixel export, PNG/JPEG/WebP encoding, custom export bounds, rotation, crop, layers, text, brush cancellation, blur/eraser performance instrumentation, recovery, Done/undo and mobile view/filter controls.
- Responsive checks cover 320×568, 360×740, 375×812, 390×844, 414×896, 768×1024, 1024×768, 1280×800, 1440×900, 1920×1080, 2560×1440 and 667×375.
- Desktop import screen and 360×740 loaded mobile filter view inspected visually.
- JavaScript syntax and whitespace checks passed.

Chrome iframe checks do not certify physical Android/iOS gestures or Safari rendering. This is a Picsart-inspired interaction/layout refinement; it does not add Picsart's cloud AI services, asset library or every Picsart feature.
