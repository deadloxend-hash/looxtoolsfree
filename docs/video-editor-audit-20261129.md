# Video editor audit — 29 November 2026

All 15 issue groups below have been fixed. This records the confirmed defects and the checks performed; it is not a claim of full CapCut feature parity or testing on every physical device.

| # | Confirmed issue | Change and evidence |
|---|---|---|
| 1 | Splitting titles created a video element with an invalid source | Media creation now accepts only video, audio and image sources. Title splitting and a five-second title-only export completed in the browser. |
| 2 | Project names lost word spaces during typing | Preserve the editing field while typing; normalize on blur. Browser entered and saved `Audit Project`. |
| 3 | Empty or invalid numeric fields could damage clip geometry | Ignore incomplete numbers and clamp numeric edits. Clearing width preserved the preview; regression tests cover empty, invalid and non-finite input. |
| 4 | Quick sliders retained old values after presets and undo | Refresh idle controls from the selected clip. Browser verified rotation 90° and undo back to 0°. |
| 5 | Audio clips exposed visual transforms and framing | Show audio controls only and reject visual actions against audio in the controller. Browser verified no Fit/Fill actions in the audio panel. |
| 6 | Desktop Canvas button only displayed a status message | Added a dedicated desktop dialog with ratios, colors and framing. Browser verified the dialog. |
| 7 | Undo omitted tracks, markers and track flags | Include tracks, lock/mute/solo state and markers in snapshots. Browser verified six tracks returning to five and one marker returning to zero. |
| 8 | Reopened library assets lost overlay layout and full source duration | Persist a bounded library template and reconstruct full-length source instances. Browser restored a six-second overlay at layer 4 and 46% dimensions, then inserted another instance. |
| 9 | Relinking already available sources could duplicate library entries | Keep only missing sources pending, match source kind, skip existing assets and regenerate source previews. Browser relinking an available source kept exactly one library asset. |
| 10 | Export unlocked disabled controls; cancellation left misleading progress | Preserve original disabled states, prevent Escape from dismissing an active export, clean up timers and reset canceled progress. Browser verified Crop remained disabled after title-only export and cancellation restored controls. |
| 11 | Asynchronous imports could overlap project changes | Guard loading/importing/exporting transitions, block conflicting project actions and ignore obsolete freeze-frame results. Source and syntax checks. |
| 12 | Removed or replaced clips retained audio connections | Disconnect obsolete source/filter/gain nodes when clips change or projects switch. Exercised media import, project reopening, audio detach and export cancellation without editor runtime errors. |
| 13 | Editing shortcuts could run behind modal dialogs | Give dialogs, text fields, dropdowns and native button Space handling priority. Browser pressed the split shortcut inside Canvas without adding a clip. |
| 14 | Original-color comparison temporarily changed the saved clip | Render a temporary comparison without mutating clip properties; autosave and export always use edited values. Source review. |
| 15 | Undo/clipboard snapshots could retain an in-flight playback lock | Exclude `_starting` from clones so restored media can play again. Dedicated regression test. |

## Validation

- 13 Node regression tests passed, covering existing timeline/keyframe/project behavior and the new numeric, media-template and snapshot cases.
- Syntax checks passed for the editor controller, pure core, mobile shell and shared crop controls.
- Browser checks used small-phone, phone and desktop layouts, real synthetic video, title-only export, cancellation and local project round trips.
- No `loox-video` runtime errors were reported in the browser console during the checks.
- Testing used a cloud Chrome browser; physical Android/iOS gesture and codec coverage is not claimed.

## Crop interaction follow-up

- Match the crop frame to the actual visible source region for Fit, Fill, zoom and pan, rather than the full letterboxed layer box.
- Preserve rotation, mirroring and scale when drawing and hit-testing the crop overlay.
- Keep a usable interior move target on small touch frames; handles resize, and interior drags preserve crop dimensions.
- Keep locked-ratio resize anchors fixed at image boundaries.
- Track one crop pointer, ignore unrelated fingers, and roll back interrupted drags.
- Apply a full frame without an automatic 3% cut, and preserve the original through Cancel and Undo.
- Added seven crop regression tests; 20 total editor tests pass. Browser testing confirmed resizing and moving a rotated real-video crop without changing its dimensions, followed by Apply, Undo and Cancel.
