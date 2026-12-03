#!/usr/bin/env python3
"""Check Next's outgoing local links against built files and HTML anchors, offline."""
import argparse
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, unquote, urljoin, urlsplit


class Document(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
        self.base = None
        self.feed(path.read_text(encoding='utf-8'))
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id') is not None:
            self.ids.add(attrs['id'])
        if tag == 'a' and attrs.get('name') is not None:
            self.ids.add(attrs['name'])
        if tag in ('a', 'area') and attrs.get('href') is not None:
            self.links.append((self.getpos()[0], attrs['href']))
        if tag == 'base' and self.base is None:
            self.base = attrs.get('href')


def origin(url):
    return (url.scheme.lower(), url.hostname, url.port or
            {'https': 443, 'http': 80}.get(url.scheme.lower()))


def check(site, site_url):
    site = Path(site).resolve()
    base = urlsplit(site_url.rstrip('/') + '/')
    if base.scheme not in ('http', 'https') or not base.hostname or base.query or base.fragment:
        raise ValueError('site.url must be an absolute HTTP(S) URL without query or fragment')
    prefix = unquote(base.path)
    sources = sorted((site / 'DOT-Design/next').rglob('*.html'))
    if not sources:
        raise ValueError('No built Next HTML pages found')
    documents = {}
    errors = []
    count = 0

    def document(path):
        if path not in documents:
            documents[path] = Document(path)
        return documents[path]

    for source in sources:
        parsed = document(source)
        source_url = urljoin(base.geturl(), quote(source.relative_to(site).as_posix()))
        document_url = urljoin(source_url, parsed.base) if parsed.base is not None else source_url
        for line, href in parsed.links:
            target = urlsplit(urljoin(document_url, href))
            if origin(target) != origin(base):
                continue
            path = unquote(target.path)
            # Other applications on the same published host are outside this site.
            if path == prefix.rstrip('/'):
                path += '/'
            if not path.startswith(prefix):
                continue
            resolved = (site / path[len(prefix):]).resolve()
            if not resolved.is_relative_to(site):
                errors.append(f'{source.relative_to(site)}:{line}: link escapes site: {href}')
                continue
            if resolved.is_dir():
                resolved /= 'index.html'
            count += 1
            if not resolved.is_file():
                errors.append(f'{source.relative_to(site)}:{line}: missing local target: {href}')
            elif target.fragment and resolved.suffix.lower() in ('.html', '.htm'):
                fragment = unquote(target.fragment)
                if fragment not in document(resolved).ids:
                    errors.append(f'{source.relative_to(site)}:{line}: missing HTML fragment: {href}')
    return len(sources), count, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path)
    parser.add_argument('site_url')
    args = parser.parse_args()
    try:
        pages, links, errors = check(args.site, args.site_url)
        if errors:
            parser.exit(1, '\n'.join(errors) + '\n')
        print(f'Rendered Next links verified: {pages} HTML pages, {links} local links')
    except (OSError, ValueError) as error:
        parser.exit(1, f'Rendered Next link check failed: {error}\n')
