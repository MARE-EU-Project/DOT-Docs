#!/usr/bin/env ruby
# Check authored substitutions and, after Antora, the actual copyable commands.
require 'yaml'
require 'cgi'

root = File.expand_path('../..', __dir__)
descriptor = YAML.load_file(File.join(root, 'DOT-Docs/antora.yml'))
attributes = descriptor.fetch('asciidoc').fetch('attributes')
version = attributes.fetch('dot-cli-release-version')
numeric = '(?:0|[1-9]\\d*)'
identifier = "(?:#{numeric}|[0-9]*[A-Za-z-][0-9A-Za-z-]*)"
semver = /\A#{numeric}\.#{numeric}\.#{numeric}(?:-#{identifier}(?:\.#{identifier})*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?\z/
abort 'dot-cli-release-version must be a concrete SemVer string (stable or prerelease)' unless
  version.is_a?(String) && version.match?(semver)
component_version = descriptor.fetch('version').to_s
if component_version != 'next' && component_version != version
  abort 'Versioned documentation must install its aligned DOT-CLI release; Next may select the current stable release'
end
catalogue = attributes.fetch('dot-cli-catalogue-ref')
abort 'dot-cli-catalogue-ref must be a full lower-case commit SHA' unless
  catalogue.is_a?(String) && catalogue.match?(/\A[0-9a-f]{40}\z/)

attribute = '{dot-cli-release-version}'
expected = {
  'dot-design/getting-started' => [
    "go install github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@v#{version}",
    "https://github.com/MARE-EU-Project/DOT-CLI/releases/tag/v#{version}",
    "sha256sum dotx-#{version}-linux-amd64", "Expected version: dotx #{version}",
    'git clone https://github.com/MARE-EU-Project/DOT-Repository.git', "git checkout --detach #{catalogue}"
  ],
  'dot-design/contributor-guide' => ["go install github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@v#{version}"],
  'dot-design/guided-demo' => ["https://github.com/MARE-EU-Project/DOT-CLI/releases/tag/v#{version}"],
  'dot-cli/installation' => ["CLI_VERSION=v#{version}",
    'go install "github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@${CLI_VERSION:-latest}"']
}

expected.each do |entry, commands|
  component, page = entry.split('/')
  path = File.join(root, "DOT-Docs/modules/#{component}/pages/#{page}.adoc")
  source = File.read(path)
  abort "#{path}: use #{attribute} for release examples" unless source.include?(attribute)
  if page == 'getting-started' && !source.include?('git checkout --detach {dot-cli-catalogue-ref}')
    abort "#{path}: catalogue checkout must use the selected release pin"
  end
  source.scan(/(\[source[^\]]*\])\n----\n(.*?)\n----/m) do |header, content|
    if [attribute, '{dot-cli-catalogue-ref}'].any? { |key| content.include?(key) } && !header.include?('subs="+attributes"')
      abort "#{path}: release command block must enable attribute substitutions"
    end
    if content.match?(/(?:go install .*dotx@v|dotx-)\d+\.\d+\.\d+/)
      abort "#{path}: release command block hard-codes the CLI version"
    end
  end

  next if ARGV.empty?

  html_path = File.join(ARGV.fetch(0), "DOT-Design/#{descriptor.fetch('version')}/#{component}/#{page}.html")
  html = File.read(html_path)
  text = CGI.unescapeHTML(html.gsub(/<[^>]*>/, ''))
  if [attribute, '{dot-cli-catalogue-ref}'].any? { |key| html.include?(key) }
    abort "#{html_path}: unresolved release attribute"
  end
  commands.each do |command|
    abort "#{html_path}: missing rendered #{command}" unless text.include?(command) || html.include?(command)
  end
end

unless ARGV.empty?
  {
    'compatibility' => [
      'verified Contract cache outside the DOT bundles',
      'A cold offline cache fails closed', 'template-based draft',
      'href="../dot-cli/composition-authoring.html"',
      'id="payload-migration-040"', '0.4.0 release baseline',
      'defaultContent', 'envFiles[].payload', 'dotx version --verbose',
      'dotx edit', 'dotx compose new --from-dots',
      'href="release-readiness.html"'
    ],
    'verification-and-examples' => [
      'id="catalogue-readiness"', 'INTERFACE_PROFILE_PASSED', 'INTERFACE_GAP',
      'not live producer acceptance', 'liveProducerAcceptance: false',
      'task testing:contracts:readiness', 'not a permanent readiness percentage'
    ],
    'guided-demo' => ['href="verification-and-examples.html#catalogue-readiness"'],
    'release-notes' => ['href="compatibility.html#payload-migration-040"', 'href="release-readiness.html"'],
    'release-readiness' => [
      'id="source-evidence"', 'id="remaining-release-gates"',
      '0.4.0 release baseline', 'liveProducerAcceptance: false',
      'pending follow-up',
      'href="compatibility.html#payload-migration-040"',
      'href="_attachments/onboarding-trial-template.md"',
      'href="release-readiness.html"',
      'task ci:deterministic', 'task ci:live', 'task testing:demo'
    ]
  }.each do |page, boundaries|
    html_path = File.join(ARGV.fetch(0), "DOT-Design/#{descriptor.fetch('version')}/dot-design/#{page}.html")
    html = File.read(html_path)
    text = CGI.unescapeHTML(html.gsub(/<[^>]*>/, '')).gsub(/\s+/, ' ')
    if text.include?('0.4.0 release baseline') && text.include?('0.4.0 remains unreleased')
      abort "#{html_path}: contradictory 0.4.0 release status"
    end
    boundaries.each do |boundary|
      abort "#{html_path}: missing rendered readiness guidance #{boundary}" unless
        text.include?(boundary) || html.include?(boundary)
    end
  end
end

puts "CLI release documentation is consistent for selected v#{version} and catalogue #{catalogue}."
