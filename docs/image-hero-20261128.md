# Image landing hero — 2026-11-28

Only `ai-image-landing.html`'s hero is redesigned. It loads dedicated `platform/image-hero.css` and `platform/image-hero.js`. The old hero setup was removed from the image-only landing script; its complete below-hero behavior remains byte-for-byte identical. The shared creative landing script and all other pages remain unchanged.

Original blue hooded-character artwork is locally stored in desktop (about 132 KiB) and mobile (about 73 KiB) WebP versions. Only the matching responsive asset is preloaded. Provenance, generation brief and applicable terms are recorded in `assets/image-landing/loox-blue-muse-rights.md`.

## Validation

- Browser checked at 320px, 390px, 768px iframe sizes and a 1363px desktop window. Document scroll width equals client width at the checked sizes. Mobile has a separate artwork crop, full-width studio CTA and compact controls.
- All six suggestion chips populated the intended text. Placeholder remains the requested static text despite the site's shared animated-placeholder initializer.
- Custom ratio uses the existing aspect-controls module. Compatible preset selection plus requested dimensions transferred in the draft (`1280 × 720`, `16:9`, `custom_dimensions_applied:false`). Unsupported exact dimensions are explicitly explained. Continuing without accepting a compatible ratio shows validation.
- Test-only public-config fixture verified available-model selection, disabled Coming Soon premium models, unavailable labels, model/prompt/ratio/custom-dimension staging. Real localhost preview verified config-failure fallback; localhost is not the production CORS origin.
- Empty prompt staged successfully and navigated to `ai-text-to-image.html#generate`. Populated prompt/model/settings were captured from the existing session-storage handoff before navigation. No generation or credit-write action is called by the new script. The real generator remains responsible for auth, validation, availability and generation confirmation.
- Header source, every byte from `.image-story` to end of page, lower-page behavior, title, meta tags and structured data compared equal to the prior commit. All seven showcases remain.
- Site static audit: 647 pages, 19,831 references, zero problems. Changed JavaScript syntax and Git whitespace checks passed.

QA harnesses and fixtures are local-only and excluded from Git.
