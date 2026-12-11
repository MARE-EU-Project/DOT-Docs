#!/usr/bin/env python3
"""Run the real guidance guard with missing, unselected and selected CLI trees."""
import os
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
GUARD = Path('DOT-Docs/scripts/test-adoption-guidance.rb')
BROKEN = ('\ndotx compose apply example.yaml --dry-run --forward api=19080\n'
          'dotx compose apply example.yaml --resume\n')
# Self-contained reference fixture: publication may run without the private CLI
# checkout. Keep saved-receipt proof distinct from unfinished-launch recovery.
FORWARD_SCOPE = '''In the matching Next source build, cleanup never signals an
integer PID or numeric process group. A valid receipt whose leader has exited
requires a fresh kernel signal-zero check proving complete process-group absence
(`ESRCH`) in the original boot and PID lookup namespace. A missing PID alone is
insufficient: a remaining group, denied permission or uncertain identity refuses
cleanup. Restart repeats this proof at final cleanup and retains exact saved
mappings and native Service/controller UID checks. This proves only the managed
group absent, not descendants that escaped it.

An unfinished marker prevents automatic cleanup or replacement. Removing a marker
merely to retry is not a safe recovery procedure; dotx does not reconcile or adopt
an unfinished launch automatically.
'''


class OptionalCheckout(unittest.TestCase):
    def run_case(self, case):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            environment = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1')
            for key in ('GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE'):
                environment.pop(key, None)
            # Read the real documentation/schema inputs without copying large
            # generated references or selecting unrelated private checkouts.
            for source in ROOT.iterdir():
                if source.name not in ('.git', '.codegraph', 'DOT-CLI', 'DOT-Docs'):
                    (root / source.name).symlink_to(source, target_is_directory=source.is_dir())
            (root / 'DOT-Docs/scripts').mkdir(parents=True)
            for source in (ROOT / 'DOT-Docs').iterdir():
                if source.name != 'scripts':
                    (root / 'DOT-Docs' / source.name).symlink_to(source, target_is_directory=source.is_dir())
            for source in (ROOT / 'DOT-Docs/scripts').iterdir():
                target = root / 'DOT-Docs/scripts' / source.name
                if source.name == GUARD.name:
                    shutil.copyfile(source, target)
                else:
                    target.symlink_to(source, target_is_directory=source.is_dir())

            def git(directory, *args):
                return subprocess.check_output(
                    ['git', '-c', 'core.hooksPath=' + os.devnull, '-c', 'commit.gpgsign=false',
                     '-c', 'user.name=Documentation fixture', '-c', 'user.email=test@example.invalid',
                     '-C', str(directory), *args], env=environment, stderr=subprocess.PIPE, text=True).strip()

            child = root / 'DOT-CLI'
            child.mkdir()
            git(child, '-c', 'init.templateDir=', 'init', '-q', '--initial-branch=main')
            # Fixture documentation only: never read an optional/unselected
            # real CLI checkout to test that publication can omit that checkout.
            version = subprocess.check_output(['ruby', '-ryaml', '-e',
                "print YAML.load_file(ARGV[0]).fetch('asciidoc').fetch('attributes').fetch('dot-cli-release-version')",
                str(ROOT / 'DOT-Docs/antora.yml')], env=environment, text=True)
            catalogue = subprocess.check_output(['ruby', '-ryaml', '-e',
                "print YAML.load_file(ARGV[0]).fetch('asciidoc').fetch('attributes').fetch('dot-cli-catalogue-ref')",
                str(ROOT / 'DOT-Docs/antora.yml')], env=environment, text=True)
            (child / 'release').mkdir()
            accepted = catalogue
            if case == 'selected-mismatched-release-pin':
                accepted = 'b' * 40 if catalogue != 'b' * 40 else 'a' * 40
                descriptor = root / 'DOT-Docs/antora.yml'
                source = descriptor.read_text()
                descriptor.unlink()  # Only the fixture's symlink, never its source.
                descriptor.write_text(re.sub(r'^version:.*$', 'version: ' + version,
                                             source, flags=re.M))
            (child / 'release/acceptance.json').write_text(json.dumps({'dotRepository': accepted}))
            source_version = version
            if case.startswith('source-'):
                source_version = '0.0.1' if version != '0.0.1' else '0.0.2'
            (child / 'VERSION').write_text(source_version + '\n')
            shown_version = version if case == 'source-drift' else source_version
            installation = ("GOPRIVATE='github.com/MARE-EU-Project/*' go install "
                            'github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@v' + shown_version)
            (child / 'README.md').write_text('Use the manifest-pinned catalogue.\n' + installation + '\n')
            helm_scope = ('**native release plus namespace**; not verified DOT ownership. '
                          'The DOT contains multiple Helm deployments. '
                          'Helm uninstall provides no UID precondition.\n')
            forward_scope = FORWARD_SCOPE
            if case == 'selected-missing-group-proof':
                forward_scope = forward_scope.replace('complete process-group absence\n(`ESRCH`)',
                                                      'missing process PID')
            elif case == 'selected-missing-pending-refusal':
                forward_scope = forward_scope.replace('prevents automatic cleanup or replacement',
                                                      'permits automatic replacement')
            (child / 'REFERENCE.md').write_text(
                installation + '\n' + helm_scope + forward_scope + '\n' +
                BROKEN.rstrip() + ' --forward api=19080\n')
            if case == 'selected-invalid':
                with (child / 'REFERENCE.md').open('a') as stream:
                    stream.write(BROKEN)
            git(child, 'add', 'VERSION', 'README.md', 'REFERENCE.md', 'release/acceptance.json')
            git(child, 'commit', '-qm', 'CLI fixture')
            selected = git(child, 'rev-parse', 'HEAD')
            git(root, '-c', 'init.templateDir=', 'init', '-q', '--initial-branch=main')
            git(root, 'update-index', '--add', '--cacheinfo', '160000,' + selected + ',DOT-CLI')
            git(root, 'commit', '-qm', 'Selected CLI fixture')
            if case == 'missing':
                shutil.rmtree(child)  # Only this test's newly created child.
            elif case == 'unselected':
                with (child / 'REFERENCE.md').open('a') as stream:
                    stream.write(BROKEN)
                git(child, 'add', 'REFERENCE.md')
                git(child, 'commit', '-qm', 'Unselected CLI fixture')
            return subprocess.run(['ruby', str(root / GUARD)], env=environment,
                                  capture_output=True, text=True, timeout=30)

    def test_optional_or_unselected_cli_does_not_block_publication(self):
        for case in ('missing', 'unselected'):
            with self.subTest(case=case):
                result = self.run_case(case)
                self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_selected_cli_still_enforces_forwarding_guidance(self):
        valid = self.run_case('selected-valid')
        self.assertEqual(0, valid.returncode, valid.stdout + valid.stderr)
        invalid = self.run_case('selected-invalid')
        self.assertNotEqual(0, invalid.returncode)
        self.assertIn('resume example loses recorded forwarding', invalid.stderr)

    def test_stable_release_rejects_a_different_catalogue_pin(self):
        result = self.run_case('selected-mismatched-release-pin')
        self.assertNotEqual(0, result.returncode)
        self.assertIn('selected release catalogue differs from immutable CLI acceptance pin', result.stderr)

    def test_selected_cli_documents_its_own_version_when_release_pin_differs(self):
        matching = self.run_case('source-valid')
        self.assertEqual(0, matching.returncode, matching.stdout + matching.stderr)
        drift = self.run_case('source-drift')
        self.assertNotEqual(0, drift.returncode)
        self.assertIn('release installation command or linked authority missing', drift.stderr)

    def test_selected_cli_requires_group_proof_and_pending_refusal(self):
        for case, boundary in (
            ('selected-missing-group-proof', 'complete process-group absence (`ESRCH`)'),
            ('selected-missing-pending-refusal', 'prevents automatic cleanup or replacement'),
        ):
            with self.subTest(case=case):
                result = self.run_case(case)
                self.assertNotEqual(0, result.returncode)
                self.assertIn('guidance boundary missing: ' + boundary, result.stderr)


if __name__ == '__main__':
    unittest.main()
