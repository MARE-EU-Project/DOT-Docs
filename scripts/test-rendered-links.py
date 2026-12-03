#!/usr/bin/env python3
"""Rendered-link regression fixtures; no network requests or Antora required."""
from pathlib import Path
import runpy
import tempfile
import unittest


check = runpy.run_path(str(Path(__file__).with_name('check-rendered-links.py')))['check']


class RenderedLinksTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.site = Path(self.temp.name)
        self.page = 'DOT-Design/next/dot-cli/index.html'
        self.url = 'https://docs.example.test/DOT-Docs'
        self.write('index.html', '<h1>Home</h1>')
        self.write('DOT-Design/next/dot-design/authoring-anchors.html',
                   '<h2 id="runtime-configuration-portability">Runtime</h2>'
                   '<span id="caf\u00e9 &amp; tea"></span><a name="legacy"></a>')

    def write(self, relative, text):
        path = self.site / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')

    def errors(self, html):
        self.write(self.page, html)
        return check(self.site, self.url)[2]

    def test_local_url_forms_and_encoded_ids(self):
        self.assertEqual([], self.errors('''
            <a href="../dot-design/authoring-anchors.html?view=full#runtime-configuration-portability">Relative</a>
            <a href="/DOT-Docs/DOT-Design/next/dot-design/authoring-anchors.html#caf%C3%A9%20%26%20tea">Encoded</a>
            <a href="https://docs.example.test:443/DOT-Docs/DOT-Design/next/dot-design/authoring-anchors.html#legacy">Absolute</a>
            <a href="//docs.example.test/DOT-Docs/">Home directory</a>
            <h2 id="self"></h2><a href="?query=yes#self">Self</a>
        '''))

    def test_encoded_path_and_html_parser_attributes(self):
        self.write('DOT-Design/next/dot-cli/with space.html', '<b id="x&gt;y"></b>')
        self.assertEqual([], self.errors("<A HREF='with%20space.html#x%3Ey'>Encoded file</A>"))

    def test_missing_local_file(self):
        errors = self.errors('<a href="missing.html#section">Broken</a>')
        self.assertEqual(1, len(errors))
        self.assertIn('missing local target: missing.html#section', errors[0])

    def test_existing_html_missing_fragment_including_legacy_reference(self):
        self.write('DOT-Design/next/dot-design/anchors-and-composition.html', '<h1>Overview</h1>')
        errors = self.errors('''
            <a href="../dot-design/authoring-anchors.html#absent">Broken ID</a>
            <a href="../dot-design/anchors-and-composition.html#_runtime_configuration_portability">Old review link</a>
        ''')
        self.assertEqual(2, len(errors))
        self.assertTrue(all('missing HTML fragment:' in error for error in errors))

    def test_external_origins_other_apps_and_non_html_fragments(self):
        self.write('DOT-Design/next/dot-cli/manual.pdf', 'PDF fixture')
        self.write('DOT-Design/next/dot-cli/schema.json', '{}')
        self.assertEqual([], self.errors('''
            <a href="https://external.example.test/missing.html#absent">External</a>
            <a href="https://docs.example.test/other-app/missing.html#absent">Other app</a>
            <a href="https://docs.example.test/DOT-Docs-other/missing.html">Sibling prefix</a>
            <a href="mailto:docs@example.test">Mail</a>
            <a href="manual.pdf#page=4">PDF</a><a href="schema.json#/$defs/Dot">JSON pointer</a>
        '''))
        self.assertIn('missing local target:', self.errors('<a href="absent.pdf#page=1">Missing PDF</a>')[0])

    def test_stable_pages_are_targets_but_not_outgoing_sources(self):
        self.write('DOT-Design/0.4.0/dot-design/index.html',
                   '<h1 id="release"></h1><a href="historical-broken.html">Immutable</a>')
        self.assertEqual([], self.errors('<a href="../../0.4.0/dot-design/index.html#release">Release</a>'))
        errors = self.errors('<a href="../../0.4.0/dot-design/index.html#absent">Broken Next link</a>')
        self.assertIn('missing HTML fragment:', errors[0])

    def test_missing_next_output_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'No built Next HTML pages'):
            check(self.site / 'empty-output', self.url)

    def test_base_href_and_site_root_url(self):
        self.assertEqual([], self.errors('''<base href="/DOT-Docs/DOT-Design/next/dot-design/">
            <a href="authoring-anchors.html#runtime-configuration-portability">Base</a>'''))
        self.write(self.page, '<a href="/index.html">Root site</a>')
        self.assertEqual([], check(self.site, 'https://docs.example.test')[2])


if __name__ == '__main__':
    unittest.main()
