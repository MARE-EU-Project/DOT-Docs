#!/usr/bin/env ruby
require 'tmpdir'
require 'fileutils'
require 'open3'
require 'rbconfig'
require 'yaml'
require 'digest'

root = File.expand_path('../..', __dir__)
pages = %w[getting-started contributor-guide guided-demo]

Dir.mktmpdir('dot-cli-release-docs-') do |fixture|
  scripts = File.join(fixture, 'DOT-Docs/scripts')
  sources = File.join(fixture, 'DOT-Docs/modules/dot-design/pages')
  cli_sources = File.join(fixture, 'DOT-Docs/modules/dot-cli/pages')
  site = File.join(fixture, 'site')
  rendered = File.join(site, 'DOT-Design/next/dot-design')
  rendered_cli = File.join(site, 'DOT-Design/next/dot-cli')
  [scripts, sources, cli_sources, rendered, rendered_cli].each { |path| FileUtils.mkdir_p(path) }
  checker = File.join(scripts, 'check-cli-release-docs.rb')
  FileUtils.cp(File.join(__dir__, 'check-cli-release-docs.rb'), checker)
  pages.each { |page| FileUtils.cp(File.join(root, "DOT-Docs/modules/dot-design/pages/#{page}.adoc"), sources) }
  FileUtils.cp(File.join(root, 'DOT-Docs/modules/dot-cli/pages/installation.adoc'), cli_sources)
  descriptor = File.join(fixture, 'DOT-Docs/antora.yml')
  catalogue = 'a' * 40
  set_version = lambda do |version, pin = catalogue|
    File.write(descriptor, YAML.dump('version' => 'next', 'asciidoc' => {'attributes' => {
      'dot-cli-release-version' => version, 'dot-cli-catalogue-ref' => pin
    }}))
  end
  set_version.call('9.8.7')
  html = '<p>sha256sum dotx-9.8.7-linux-amd64 Expected version: dotx <code>9.8.7</code></p>' \
    '<p>go install github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@v9.8.7</p>' \
    '<p>dotx 9.8.7 <a href="https://github.com/MARE-EU-Project/DOT-CLI/releases/tag/v9.8.7">Release</a></p>' \
    '<p>git clone https://github.com/MARE-EU-Project/DOT-Repository.git</p>' \
    "<p>git checkout --detach #{catalogue}</p>" \
    '<a href="verification-and-examples.html#catalogue-readiness">Readiness</a>'
  html += '<p>CLI_VERSION=v9.8.7</p><p>go install "github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@${CLI_VERSION:-latest}"</p>'
  install_pages = pages.map { |page| File.join(rendered, "#{page}.html") }
  install_pages << File.join(rendered_cli, 'installation.html')
  install_pages.each { |page| File.write(page, html) }
  boundary_html = {
    'compatibility' => '<p>verified Contract cache outside the DOT bundles; A cold offline cache fails closed; template-based draft</p>' \
      '<a href="../dot-cli/composition-authoring.html">Create a composition</a>' \
      '<h2 id="payload-migration-040">Payload migration</h2>' \
      '<p>0.4.0 release baseline; defaultContent; envFiles[].payload; dotx version --verbose; dotx edit; dotx compose new --from-dots</p>' \
      '<a href="release-readiness.html">Release readiness</a>',
    'verification-and-examples' => '<h2 id="catalogue-readiness">Readiness</h2>' \
      '<p>INTERFACE_PROFILE_PASSED INTERFACE_GAP: not live producer acceptance; liveProducerAcceptance: false; ' \
      'task testing:contracts:readiness; not a permanent readiness percentage</p>',
    'release-notes' => '<a href="compatibility.html#payload-migration-040">Migration</a>' \
      '<a href="release-readiness.html">Release readiness</a>',
    'release-readiness' => '<h2 id="source-evidence">Source evidence</h2>' \
      '<h2 id="remaining-release-gates">Open gates</h2>' \
      '<p>0.4.0 release baseline; liveProducerAcceptance: false; pending follow-up</p>' \
      '<a href="compatibility.html#payload-migration-040">Migration</a>' \
      '<a href="_attachments/onboarding-trial-template.md">Trial record</a>' \
      '<a href="release-readiness.html">Sidebar entry</a>' \
      '<pre>task ci:deterministic; task ci:live; task testing:demo</pre>'
  }
  boundary_html.each { |page, content| File.write(File.join(rendered, "#{page}.html"), content) }

  check = lambda do |label, success|
    stdout, stderr, status = Open3.capture3(RbConfig.ruby, checker, site)
    abort "#{label}: expected success=#{success}, got #{status.exitstatus}\n#{stdout}#{stderr}" unless status.success? == success
  end
  check.call('independent published version and rendered syntax-highlighting tags', true)

  %w[compatibility release-readiness].each do |page|
    output = File.join(rendered, "#{page}.html")
    File.write(output, boundary_html.fetch(page) + '<p>0.4.0 remains unreleased</p>')
    check.call("contradictory stable release status in #{page}", false)
    File.write(output, boundary_html.fetch(page))
  end

  # Stable/versioned components must not ship installation commands for another
  # release. Next intentionally keeps its selected stable binary until promotion.
  %w[9.8.7 9.8.6 9.8.7-rc.1].each do |component|
    metadata = YAML.load_file(descriptor)
    metadata['version'] = component
    File.write(descriptor, YAML.dump(metadata))
    stdout, stderr, status = Open3.capture3(RbConfig.ruby, checker)
    abort "misaligned versioned installation #{component}: #{stdout}#{stderr}" unless
      status.success? == (component == '9.8.7')
  end
  set_version.call('9.8.7')

  boundary_html.each do |page, content|
    output = File.join(rendered, "#{page}.html")
    # Reject missing evidence levels, stale cache advice and broken guide links.
    content.scan(/href="[^"]+"|id="[^"]+"|INTERFACE_PROFILE_PASSED|INTERFACE_GAP|not live producer acceptance|liveProducerAcceptance: false|task testing:contracts:readiness|not a permanent readiness percentage|verified Contract cache outside the DOT bundles|A cold offline cache fails closed|template-based draft|0\.4\.0 release baseline|pending follow-up|defaultContent|envFiles\[\]\.payload|dotx version --verbose|dotx edit|dotx compose new --from-dots|task ci:deterministic|task ci:live|task testing:demo/).each do |boundary|
      File.write(output, content.sub(boundary, ''))
      check.call("missing rendered #{boundary}", false)
    end
    File.write(output, content)
  end
  guided_output = File.join(rendered, 'guided-demo.html')
  File.write(guided_output, html.sub('#catalogue-readiness', '#missing-readiness'))
  check.call('broken guided-demo readiness link', false)
  # A source-qualified demo links to release selection instead of repeating
  # an installer or a version-output block. Its artifact link must still match.
  demo_html = '<p>Use the matching pinned source checkout.</p>' \
    '<a href="https://github.com/MARE-EU-Project/DOT-CLI/releases/tag/v9.8.7">Selected release</a>' \
    '<a href="verification-and-examples.html#catalogue-readiness">Readiness</a>'
  File.write(guided_output, demo_html)
  check.call('demo links to its release without duplicating installation', true)
  File.write(guided_output, demo_html.sub('/tag/v9.8.7', '/tag/v9.8.6'))
  check.call('demo release selection is stale', false)
  File.write(guided_output, demo_html.sub(/<a href="https:[^>]+>Selected release<\/a>/, ''))
  check.call('demo release selection link is absent', false)
  File.write(guided_output, html)

  %w[0.3.0-rc.1 1.2.3-alpha.0+build.001 1.2.3+build.001].each do |candidate|
    set_version.call(candidate)
    install_pages.each { |page| File.write(page, html.gsub('9.8.7', candidate)) }
    check.call("concrete release #{candidate}", true)
  end
  set_version.call('9.8.7')
  install_pages.each { |page| File.write(page, html) }

  source = File.join(sources, 'getting-started.adoc')
  original = File.read(source)
  release_block = /^(\[source,bash),subs="\+attributes"(\]\n----\n(?:(?!^----).)*?cmd\/dotx@v\{dot-cli-release-version\})/m
  missing_substitutions = original.sub(release_block, '\1\2')
  abort 'release command block fixture did not match' if missing_substitutions == original
  File.write(source, missing_substitutions)
  check.call('missing source-block substitutions', false)
  File.write(source, original.sub('cmd/dotx@v{dot-cli-release-version}', 'cmd/dotx@v9.8.7'))
  check.call('hard-coded release command', false)
  File.write(source, original)
  File.write(source, original.sub('git checkout --detach {dot-cli-catalogue-ref}', "git checkout --detach #{catalogue}"))
  check.call('hard-coded catalogue checkout', false)
  File.write(source, original)

  # Execute the authored verification and install block using fixture downloads.
  # PATH doubles keep the user's HOME and installed CLI untouched.
  fresh_install = original.split('// tag::tutorial-fresh-install[]', 2).fetch(1)
    .split('// end::tutorial-fresh-install[]', 2).first
  verification = fresh_install.scan(/\[source,bash,subs="\+attributes"\]\n----\n(.*?)\n----/m)
    .map(&:first).join("\n\n")
  abort 'Missing documented binary verification/install commands' unless
    verification.include?('sha256sum ') && verification.include?('install ')
  verification = verification.gsub('{dot-cli-release-version}', '9.8.7')
  Dir.mktmpdir('dot-cli-install-docs-') do |download|
    tools = File.join(download, 'tools')
    workspace = File.join(download, 'dot-quickstart-download')
    home = File.join(download, 'home')
    [tools, workspace, home].each { |path| FileUtils.mkdir_p(path) }
    File.write(File.join(tools, 'install'), "#!/bin/sh\nprintf installed > \"$INSTALL_SENTINEL\"\n")
    File.write(File.join(tools, 'dotx'), "#!/bin/sh\nexit 0\n")
    FileUtils.chmod(0o755, Dir.glob(File.join(tools, '*')))
    binary = File.join(workspace, 'dotx-9.8.7-linux-amd64')
    other = File.join(download, 'other-asset')
    marker = File.join(download, 'installed')
    File.write(other, 'unrelated asset')
    %w[valid missing-entry changed-binary missing-binary existing-bin].each do |mode|
      FileUtils.rm_f(marker)
      private_bin = File.join(workspace, 'bin')
      FileUtils.rm_rf(private_bin)
      if mode == 'existing-bin'
        FileUtils.mkdir_p(private_bin)
        File.write(File.join(private_bin, 'dotx'), 'original lifecycle binary')
      end
      File.write(binary, 'fixture binary')
      digest = Digest::SHA256.file(binary).hexdigest
      sums = "#{digest}  #{File.basename(binary)}\n"
      sums = "#{Digest::SHA256.file(other).hexdigest}  other-asset\n" if mode == 'missing-entry'
      File.write(File.join(workspace, 'SHA256SUMS'), sums)
      File.write(binary, 'changed bytes') if mode == 'changed-binary'
      FileUtils.rm_f(binary) if mode == 'missing-binary'
      stdout, stderr, status = Open3.capture3(
        { 'PATH' => "#{tools}:#{ENV.fetch('PATH')}", 'INSTALL_SENTINEL' => marker, 'HOME' => home },
        'bash', '-c', verification, chdir: download)
      expected = mode == 'valid'
      abort "unsafe documented installation (#{mode}): #{stdout}#{stderr}" unless
        status.success? == expected && File.exist?(marker) == expected
      if mode == 'existing-bin'
        abort 'existing CLI was replaced' unless File.read(File.join(private_bin, 'dotx')) == 'original lifecycle binary'
      end
    end
  end

  output = File.join(rendered, 'getting-started.html')
  File.write(output, html + '{dot-cli-release-version}')
  check.call('unresolved rendered attribute', false)
  File.write(output, html.gsub('9.8.7', '9.8.6'))
  check.call('stale rendered release', false)
  File.write(output, html)

  File.write(output, html + '{dot-cli-catalogue-ref}')
  check.call('unresolved catalogue attribute', false)
  File.write(output, html.gsub(catalogue, 'b' * 40))
  check.call('stale rendered catalogue', false)
  File.write(output, html)

  ['next', 'v1.2.3', '01.2.3', '1.2.3-rc.01', '1.2.3-', '1.2.3-rc..1',
   '1.2.3+bad_metadata', ' 1.2.3', '1.2.3 ', nil].each do |invalid|
    set_version.call(invalid)
    check.call("invalid release #{invalid.inspect}", false)
  end
  ['a' * 7, 'A' * 40, 'main', nil].each do |invalid|
    set_version.call('9.8.7', invalid)
    check.call("invalid catalogue pin #{invalid.inspect}", false)
  end
end

puts 'CLI release documentation regression checks passed.'
