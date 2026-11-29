"""Check public HTML, crawlable links, metadata and launch sitemap consistency."""
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
import json
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://deadloxend-hash.github.io/looxtoolsfree/'
# These fragments are application routes handled by loox-image-generator.js.
ROUTED_FRAGMENTS = {'ai-text-to-image.html': {'generate', 'templates'}}

class Document(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.meta = defaultdict(list)
        self.links = []
        self.ids = set()
        self.canonicals = []
        self.title = ''
        self.heading = 0
        self.text = []
        self.base = None
        self.in_title = False
        self.ignore = 0
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag in ('script', 'style', 'svg'):
            self.ignore += 1
        if tag == 'title':
            self.in_title = True
        if tag == 'h1':
            self.heading += 1
        if tag == 'meta':
            self.meta[attrs.get('name', attrs.get('property', '')).lower()].append(attrs.get('content', ''))
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonicals.append(attrs.get('href'))
        if tag == 'base':
            self.base = attrs.get('href')
        if tag == 'a' and attrs.get('href'):
            self.links.append(attrs['href'])

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'svg'):
            self.ignore = max(0, self.ignore - 1)
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif not self.ignore:
            self.text.append(data)


def audit():
    errors = []
    pages = {}
    for path in sorted(ROOT.glob('*.html')) + sorted(ROOT.glob('learn/*/*.html')):
        relative = path.relative_to(ROOT).as_posix()
        pages[relative] = Document(path.read_text())
    indexable = {name: doc for name, doc in pages.items()
                 if not any('noindex' in value for value in doc.meta['robots'])}
    titles, descriptions = defaultdict(list), defaultdict(list)
    for name, doc in indexable.items():
        title = doc.title.strip()
        titles[title].append(name)
        description = doc.meta['description']
        if not title or len(description) != 1 or not description[0].strip():
            errors.append(f'{name}: missing title or a single description')
        if description:
            descriptions[description[0]].append(name)
        if doc.heading < 1:
            errors.append(f'{name}: missing main heading')
        if len(' '.join(doc.text).split()) < 100:
            errors.append(f'{name}: review insufficient static text')
        expected = BASE + ('' if name == 'index.html' else name)
        if doc.canonicals != [expected]:
            errors.append(f'{name}: expected one self canonical')
        if doc.meta['og:title'] != [title] or doc.meta['og:description'] != description:
            errors.append(f'{name}: social metadata differs from page metadata')
        if doc.meta['og:url'] != [expected]:
            errors.append(f'{name}: social URL differs from canonical')
        base = urljoin(expected, doc.base) if doc.base else expected
        for href in doc.links:
            url = urljoin(base, href)
            if not url.startswith(BASE):
                continue
            relative = unquote(urlsplit(url).path[len(urlsplit(BASE).path):]) or 'index.html'
            if relative.endswith('.html') and not (ROOT / relative).is_file():
                errors.append(f'{name}: broken link to {relative}')
            fragment = unquote(urlsplit(url).fragment)
            if fragment and relative in pages and fragment not in pages[relative].ids and fragment not in ROUTED_FRAGMENTS.get(relative, set()):
                errors.append(f'{name}: broken section link to {relative}#{fragment}')
    for kind, groups in [('title', titles), ('description', descriptions)]:
        for value, paths in groups.items():
            if len(paths) > 1:
                errors.append(f'Duplicate {kind}: {paths}')
    urls = [el.text for el in ET.parse(ROOT / 'sitemap.xml').iter()
            if el.tag == '{http://www.sitemaps.org/schemas/sitemap/0.9}loc']
    expected_urls = {BASE + ('' if name == 'index.html' else name) for name in indexable}
    if len(urls) != len(set(urls)) or set(urls) != expected_urls:
        errors.append('Sitemap differs from indexable canonical URLs')
    manifest = json.loads((ROOT / 'docs/launch-indexing.json').read_text())
    if set(manifest['indexable']) != expected_urls:
        errors.append('Launch indexing manifest differs from public pages')
    for name in ['account.html', 'settings.html', 'auth-callback.html', 'support.html',
                 'creator.html', 'collections.html', 'ai-video-landing.html',
                 'ai-video-generator.html', 'upgrade.html', 'company.html', 'ai-media-tools.html']:
        if not any('noindex' in rule for rule in pages[name].meta['robots']):
            errors.append(f'{name}: private, upcoming or consolidated page must remain noindex')
    robots = (ROOT / 'robots.txt').read_text()
    if 'Sitemap: ' + BASE + 'sitemap.xml' not in robots:
        errors.append('robots.txt must advertise the sitemap')
    print(json.dumps({'publicPagesChecked': len(pages), 'indexable': len(indexable),
                      'noindex': len(pages) - len(indexable), 'errors': sorted(set(errors))}, indent=2))
    return bool(errors)

if __name__ == '__main__':
    raise SystemExit(audit())
