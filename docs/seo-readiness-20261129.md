# LOOX search indexing readiness — 29 November 2026

Reviewed 647 HTML document routes (top-level pages and localized guides). The launch sitemap now contains 496 canonical URLs; 151 private, upcoming, alternate or unfinished routes remain noindex.

## Changes

- Added distinct titles and descriptions for Community, Trending, Templates, the AI image landing page, video editing and its guide, support/resources, policies and format converters.
- Added static introductions and helpful collection text to the discovery pages, with crawlable links to image creation, the photo editor, guides and AI tools. Gallery loading continues independently.
- Added main headings to standalone localized guides; descriptions now identify each specific tool in the guide's language. Existing workflow explanations and FAQs remain visible.
- Removed duplicate cropper description tags and synchronized Open Graph titles, descriptions and canonical URLs.
- Canonicalized the older company and AI media directory pages to About and All AI Tools; excluded those duplicate destinations and private support requests from indexing.
- Updated the indexing policy to retain PDF, audio, conversion, developer and everyday category pages and the video editor guide when rebuilding the sitemap.
- Fixed standalone guides’ instruction links so they stay on the current guide despite its shared asset base URL.
- Added a repeatable SEO audit and a GitHub Actions check, including section-link validation and recognized application routes.

## Verification

- `python3 scripts/seo-readiness-audit.py`: 647 pages checked; 496 indexable; 151 noindex; zero errors.
- No duplicate titles/descriptions, missing primary headings, broken local HTML links, conflicting social metadata, or sitemap/canonical mismatches on indexable pages.
- Live HTTP checks before deployment: all 498 URLs in the previous sitemap returned HTTP 200; no X-Robots-Tag noindex responses.
- Utility directory regression and public publishing-policy checks passed.
- SEO policy rebuild is idempotent.

## Indexing scope

Account, settings, authentication callbacks, personal collections/profiles, private support requests, payment pages and AI Video coming-soon pages remain excluded. No attempt was made to mark an unfinished service ready by adding marketing copy.

Technical readiness does not establish that a search engine has indexed a URL. Submit the published sitemap in Google Search Console and Bing Webmaster Tools, and use their URL inspection reports to check actual indexing and any search-engine-specific reasons for exclusion.

To validate later edits, run `python3 scripts/seo-readiness-audit.py`. After intentionally changing availability, update `scripts/launch-seo.py`, rebuild the launch policy, and rerun the audit.
