#!/usr/bin/env ruby
# Check editor wiring against real generated schemas; never create new schemas.
require 'json'
require 'open3'
require 'shellwords'
require 'yaml'

root = File.expand_path('../..', __dir__)

# Current enum documentation must follow the generated model, including additions.
# Check the bounded current-values paragraph, not historical examples elsewhere.
def check_catalogue_enum_guidance(text, standards, formats)
  section = text[/Current catalogue Contracts use.*?(?=New to DOTs\?)/m]
  raise 'current catalogue enum guidance missing' unless section
  (standards + formats).uniq.each do |value|
    raise "missing generated enum value #{value}" unless section.include?("`#{value}`")
  end
end


verification = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/verification-and-examples.adoc'))
if verification.match?(/OpenMetrics and SPARQL are proposed native profiles/) ||
   !verification.include?('`SPARQL` Contract standard') || !verification.include?('`N_TRIPLES`')
  raise 'current SPARQL documentation contradicts the generated model'
end

def check_current_identity_guidance(text)
  normalized = text.gsub(/\s+/, ' ')
  stale = ['DOT Skill UUID', 'stable DOT UUID', 'same DOT UUID/version',
           'DOT identity is the canonical UUID', 'Skill` as a standalone entity with stable UUID']
  raise 'obsolete UUID identity guidance' if stale.any? { |phrase| normalized.include?(phrase) }
end

%w[README.md .agents/decisions/reusable-dot-roots.md
   .agents/decisions/dot-repository-authoritative-definitions.md
   .agents/decisions/sfc-requirements-disposition.md].each do |path|
  check_current_identity_guidance(File.read(File.join(root, path)))
end
['DOT Skill UUID is authoritative', 'the stable DOT UUID',
 'Multiple PoCs reuse the same DOT UUID/version'].each do |stale|
  rejected = false
  begin
    check_current_identity_guidance(stale)
  rescue RuntimeError
    rejected = true
  end
  raise 'stale identity negative control accepted' unless rejected
end

def check_associations(base, settings, prefix, scenarios: false)
  expected = "./#{prefix}schema.json"
  entries = settings.fetch('json.schemas')
  raise 'dot.json must use the local generated schema' unless
    entries.any? { |entry| entry.fetch('fileMatch').include?('**/dot.json') && entry.fetch('url') == expected }
  yaml_path = "./#{prefix}composition-v1.schema.json"
  matches = settings.fetch('yaml.schemas').fetch(yaml_path)
  raise 'composition association missing' unless matches.include?('**/composition.yaml')
  raise 'scenario association missing' if scenarios && !matches.include?('**/scenario.yaml')
  [expected, yaml_path].each do |path|
    schema = JSON.parse(File.read(File.join(base, path)))
    raise "not generated JSON Schema: #{path}" unless schema.fetch('$schema').include?('2020-12')
  end
end

[[root, 'DOT-Repository/Schema/', true], [File.join(root, 'DOT-Repository'), 'Schema/', false]].each do |base, prefix, scenarios|
  settings = JSON.parse(File.read(File.join(base, '.vscode/settings.json')))
  check_associations(base, settings, prefix, scenarios: scenarios)
  extensions = JSON.parse(File.read(File.join(base, '.vscode/extensions.json')))
  raise 'YAML extension recommendation missing' unless extensions.fetch('recommendations').include?('redhat.vscode-yaml')
  mutations = [
    ->(s) { s['json.schemas'].first['url'] = 'https://example.invalid/mutable/schema.json' },
    ->(s) { s['json.schemas'].first['fileMatch'] = ['**/composition.lock.json'] },
    ->(s) { s['yaml.schemas'] = {} }
  ]
  mutations.each do |mutate|
    changed = Marshal.load(Marshal.dump(settings))
    mutate.call(changed)
    rejected = false
    begin
      check_associations(base, changed, prefix, scenarios: scenarios)
    rescue KeyError, RuntimeError
      rejected = true
    end
    raise 'broken editor association accepted by guard' unless rejected
  end
end

page = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/adopting-dot.adoc'))
[
  'dotx repository resolve Prometheus@3.15.1 --repository .',
  'dotx tool check --dot "$PROMETHEUS_BUNDLE" --deployment docker-compose',
  'Use the matching source CLI and catalogue submodules from one DOT-Design',
  'git rev-parse HEAD &&',
  'Use its immutable release tag, checksum, acceptance manifest and matching',
  'proposed usability goals, not measured results', 'No participants have been enrolled',
  'No downloads, installation, cluster startup', 'source version label alone'
].each { |text| raise "adoption guidance missing: #{text}" unless page.include?(text) }
warmup = 'dotx validate "$PROMETHEUS_BUNDLE" --repository . --profile reusable &&'
tool_check = 'dotx tool check --dot "$PROMETHEUS_BUNDLE" --deployment docker-compose'
unless page.index(warmup) && page.index(warmup) < page.index(tool_check)
  raise 'bundle readiness example must warm the verified cache before its offline check'
end
handoff = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/integration-handoff.adoc'))
raise 'stale UUID-only identity guidance' if handoff.include?('DOTs, Contracts, and Anchors by stable UUID') || handoff.include?('Skill` UUID references')
raise 'missing textual identity guidance' unless handoff.include?('case-sensitive textual IDs')
%w[dot-design].each do |mod|
  nav = File.read(File.join(root, "DOT-Docs/modules/#{mod}/nav.adoc"))
  raise "adoption page missing from #{mod} navigation" unless nav.include?('adopting-dot.adoc[')
  raise "compatibility policy missing from #{mod} navigation" unless nav.include?('compatibility.adoc[')
end
compatibility = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/compatibility.adoc'))
[
  'task testing:compatibility', 'new public model/profile version',
  '*no automatic migration command*', 'new minor version',
  'not a claim that the whole historical catalogue is accepted unchanged'
].each do |text|
  raise "compatibility boundary missing: #{text}" unless compatibility.gsub(/\s+/, ' ').include?(text)
end

# These are evidence boundaries, not another readiness classifier or inventory.
# Exercise each missing-boundary mutation against the same check as real docs.
def check_guidance_boundaries(text, required)
  normalized = text.gsub(/\s+/, ' ')
  required.each do |phrase|
    raise "guidance boundary missing: #{phrase}" unless normalized.include?(phrase)
  end
end

def verify_guidance_boundaries(text, required)
  check_guidance_boundaries(text, required)
  normalized = text.gsub(/\s+/, ' ')
  required.each do |phrase|
    begin
      check_guidance_boundaries(normalized.gsub(phrase, ''), required)
    rescue RuntimeError => error
      raise unless error.message == "guidance boundary missing: #{phrase}"
      next
    end
    raise "missing-boundary negative control accepted: #{phrase}"
  end
end

# Check the artifact coordinates and compatibility link together, without
# requiring a particular sentence or presenting source-only fixes as released.
def check_source_release_note(text, release)
  note = text.split(/\n\s*\n/).find do |paragraph|
    paragraph.include?('xref:dot-design:compatibility.adoc[') && paragraph.match?(/\bNext\b/)
  end
  unless note && %w[CLI source build].all? { |word| note.match?(/\b#{word}\b/i) } && note.include?("`v#{release}`")
    raise 'missing matching-source/released-binary compatibility note'
  end
end

def verify_source_release_note(text, release)
  check_source_release_note(text, release)
  ['Next', 'source', "`v#{release}`", 'xref:dot-design:compatibility.adoc['].each do |token|
    begin
      check_source_release_note(text.gsub(token, ''), release)
    rescue RuntimeError => error
      raise unless error.message == 'missing matching-source/released-binary compatibility note'
      next
    end
    raise "missing source/release negative control accepted: #{token}"
  end
end

def check_stable_selection_guidance(text)
  normalized = text.gsub(/\s+/, ' ').downcase
  ['selected candidate', 'published candidate baseline',
   'published cli release candidate', 'the published candidate'].each do |phrase|
    raise "stable release described as a candidate: #{phrase}" if normalized.include?(phrase)
  end
end

def selected_checkout?(root, child)
  selected, selection_status = Open3.capture2('git', '-C', root, 'rev-parse', "HEAD:#{child}", err: File::NULL)
  checked_out, checkout_status = Open3.capture2('git', '-C', File.join(root, child),
                                              'rev-parse', 'HEAD', err: File::NULL)
  selection_status.success? && checkout_status.success? && selected.strip == checked_out.strip
end

def check_catalogue_example_ids(text, known_ids)
  text.scan(/(?:dotx repository (?:inspect|resolve) |source: repository:\/\/)([A-Za-z0-9._+-]+@[A-Za-z0-9._+-]+)/).flatten.each do |id|
    raise "README example is absent from selected catalogue: #{id}" unless known_ids.include?(id)
  end
end

descriptor = YAML.load_file(File.join(root, 'DOT-Docs/antora.yml'))
selected_version = descriptor.fetch('asciidoc').fetch('attributes').fetch('dot-cli-release-version')
channel, channel_status = Open3.capture2('bash', File.join(root, 'scripts/release-channel.sh'), selected_version)
raise 'cannot classify selected documentation release' unless channel_status.success?
if channel.strip == 'stable'
  %w[dot-design/pages/getting-started.adoc dot-design/pages/adopting-dot.adoc
     dot-cli/pages/authoring.adoc dot-cli/pages/composition-authoring.adoc
     dot-design/partials/official-demo-route.adoc].each do |path|
    check_stable_selection_guidance(File.read(File.join(root, 'DOT-Docs/modules', path)))
  end
end
['The selected candidate is available', '*Published candidate baseline:*',
 'Use the published CLI release candidate', 'The published candidate includes the command'].each do |stale|
  begin
    check_stable_selection_guidance(stale)
  rescue RuntimeError
    next
  end
  raise 'stale candidate-selection negative control accepted'
end

def release_installation(version)
  "GOPRIVATE='github.com/MARE-EU-Project/*' go install github.com/MARE-EU-Project/DOT-CLI/cmd/dotx@v#{version}"
end

installation = release_installation(selected_version)

# Entry points may link to the installation authority instead of duplicating
# versioned commands. Follow only reviewed local documents: never fetch a URL.
def check_release_installation_route(text, installation, authorities)
  normalized = text.gsub(/\s+/, ' ')
  return if normalized.include?(installation)

  authorities.each do |target, document, command|
    next unless text.match?(target)
    return if document.gsub(/\s+/, ' ').include?(command)
  end
  raise 'release installation command or linked authority missing'
end

def verify_release_installation_route(text, installation, authorities)
  check_release_installation_route(text, installation, authorities)
  # Both halves of an indirect route matter: a link alone proves nothing, and
  # a correct command in an undiscoverable reference is not an entry point.
  linked = '[install](REFERENCE.md#install-a-release-with-go)'
  source = [[/\]\(REFERENCE\.md#install-a-release-with-go\)/, installation, installation]]
  check_release_installation_route(linked, installation, source)
  [[linked, [[source[0][0], '', installation]]], ['No installation route here.', source]].each do |entry, references|
    begin
      check_release_installation_route(entry, installation, references)
    rescue RuntimeError => error
      raise unless error.message == 'release installation command or linked authority missing'
      next
    end
    raise 'broken release-installation route negative control accepted'
  end
end

def check_release_alignment_guidance(text)
  normalized = text.gsub(/\s+/, ' ')
  if normalized.match?(/\b(?:domain.{0,80}CLI|CLI.{0,80}domain).{0,80}\b(?:need not share|do not need to share|may (?:use|have) different|can (?:use|have) different|independent release numbers)\b/i)
    raise 'obsolete independent Domain/CLI release-number guidance'
  end
end

%w[README.md DOT-Domain/README.md DOT-Docs/modules/dot-design/pages/index.adoc].each do |path|
  check_release_alignment_guidance(File.read(File.join(root, path)))
end
['The Java domain and independently released CLI need not share a release number.',
 'Domain and CLI may use different release numbers.'].each do |text|
  begin
    check_release_alignment_guidance(text)
  rescue RuntimeError
    next
  end
  raise 'stale release-number guidance negative control accepted'
end
check_release_alignment_guidance('Domain and CLI use aligned release numbers; exact source revisions still matter.')

contributor = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/contributor-guide.adoc'))
attribute_installation = installation.sub("@v#{selected_version}", '@v{dot-cli-release-version}')
def substituted_installation_blocks(text)
  text.scan(/^\[source,bash([^\]]*)\]\s*\n----\s*\n(.*?)^----\s*$/m).filter_map do |attributes, body|
    body if attributes.match?(/\bsubs\s*=\s*["']?\+attributes\b/)
  end.join("\n")
end
contributor_authority = substituted_installation_blocks(contributor)
raise 'release installation attribute is not substituted' unless contributor_authority.include?(attribute_installation)
raise 'missing attribute-substitution negative control accepted' unless
  substituted_installation_blocks("[source,bash]\n----\n#{attribute_installation}\n----\n").empty?
verify_release_installation_route(File.read(File.join(root, 'README.md')), installation, [
  [%r{\]\(https://[^)\s]+/contributor-guide\.html(?:#[^)]+)?\)}, contributor_authority, attribute_installation]
])
# Resume retains the preceding preview's forwards; parse argv rather than prose.
def verify_reference_resume_forwards(text)
  commands = text.gsub(/\\\n\s*/, ' ').lines.filter_map do |line|
    Shellwords.split(line) if line.start_with?('dotx compose apply ')
  end
  commands.each_with_index do |command, index|
    next unless command.include?('--resume')
    preview = commands.take(index).reverse.find do |candidate|
      candidate[3] == command[3] && candidate.include?('--dry-run')
    end
    raise 'resume example needs a matching deployment preview' unless preview
    forwards = ->(args) { args.each_index.filter_map { |i| args[i + 1] if args[i] == '--forward' }.sort }
    raise 'resume example loses recorded forwarding' unless forwards.call(command) == forwards.call(preview)
  end
end
if File.file?(File.join(root, 'DOT-CLI/README.md')) && selected_checkout?(root, 'DOT-CLI')
  cli_readme = File.read(File.join(root, 'DOT-CLI/README.md'))
  reference = File.read(File.join(root, 'DOT-CLI/REFERENCE.md'))
  verify_reference_resume_forwards(reference)
  verify_guidance_boundaries(reference, [
    '**native release plus namespace**', 'not verified DOT ownership',
    'contains multiple Helm deployments', 'Helm uninstall provides no UID precondition'
  ])
  # Standalone CLI instructions travel with the source checkout. The Antora
  # installation route above instead selects the published CLI and its catalogue.
  source_installation = release_installation(File.read(File.join(root, 'DOT-CLI/VERSION')).strip)
  verify_release_installation_route(cli_readme, source_installation, [
    [/\]\(REFERENCE\.md#install-a-release-with-go\)/, reference, source_installation]
  ])
  verify_guidance_boundaries(cli_readme, ['manifest-pinned catalogue'])
  if selected_checkout?(root, 'DOT-Repository')
    known_ids = Dir.glob(File.join(root, 'DOT-Repository/DOTs/**/dot.json')).map do |path|
      JSON.parse(File.read(path)).fetch('id')
    end
    check_catalogue_example_ids(cli_readme, known_ids)
    begin
      check_catalogue_example_ids('dotx repository inspect Prometheus@0.0.0-obsolete', known_ids)
    rescue RuntimeError
      rejected_stale_id = true
    end
    raise 'obsolete README catalogue ID accepted' unless rejected_stale_id
  end
end

verify_guidance_boundaries(compatibility, [
  'verified Contract cache outside the DOT bundles',
  'A cold offline cache fails closed', 'Cached bytes are rehashed',
  '`dotx compose new` already creates a template-based draft',
  'does not infer a new graph', 'create a lock automatically',
  'xref:dot-cli:composition-authoring.adoc['
])
raise 'obsolete local-asset offline guidance' if compatibility.include?('where complete local assets exist')

readiness_boundaries = [
  'INTERFACE_PROFILE_PASSED', 'INTERFACE_GAP', 'not live producer acceptance',
  'official Contracts', 'source-derived Contracts', 'brokers',
  'planning definitions and stubs', 'producer doubles',
  'task testing:contracts:warm', 'task testing:contracts:readiness',
  'liveProducerAcceptance: false', "each definition's SHA-256",
  'Regenerate it after catalogue changes', 'not a permanent readiness percentage'
]
verification = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/verification-and-examples.adoc'))
verify_guidance_boundaries(verification, readiness_boundaries)
# Publication must not gain a dependency on private submodule checkouts or on
# whatever another job left in an unselected child worktree on a shared runner.
# Validate the README only when its checkout is the one selected by this source.
# A frozen catalogue README can predate the selected CLI release. Its own
# concrete release hint is historical; the release's exact acceptance pin is
# authoritative for the selected binary/catalogue pair.
def catalogue_snapshot_release(text, root)
  version = text[/DOT-CLI v([0-9][0-9A-Za-z.+-]*)(?=[\s\]`),]|$)/, 1]
  raise 'catalogue snapshot needs a concrete CLI release hint' unless version
  _, status = Open3.capture2('bash', File.join(root, 'scripts/release-channel.sh'), version, err: File::NULL)
  raise 'catalogue snapshot needs a concrete CLI release hint' unless status.success?
  version
end

def check_selected_release_catalogue(selected, accepted)
  unless selected.is_a?(String) && selected.match?(/\A[0-9a-f]{40}\z/) && selected == accepted
    raise 'selected release catalogue differs from immutable CLI acceptance pin'
  end
end

raise 'historical snapshot release rejected' unless catalogue_snapshot_release('DOT-CLI v0.4.0', root) == '0.4.0'
['DOT-CLI vlatest', 'DOT-CLI v0.4', 'No release hint'].each do |invalid|
  begin
    catalogue_snapshot_release(invalid, root)
  rescue RuntimeError
    next
  end
  raise 'invalid snapshot release hint accepted'
end
check_selected_release_catalogue('a' * 40, 'a' * 40)
[['b' * 40, 'a' * 40], ['a' * 39, 'a' * 39]].each do |selected, accepted|
  begin
    check_selected_release_catalogue(selected, accepted)
  rescue RuntimeError
    next
  end
  raise 'invalid release catalogue pin accepted'
end
# Next may intentionally document an older released binary while its source
# fixtures advance. A stable release must use its selected CLI acceptance pin.
if descriptor.fetch('version').to_s != 'next' && selected_checkout?(root, 'DOT-CLI')
  acceptance = JSON.parse(File.read(File.join(root, 'DOT-CLI/release/acceptance.json')))
  check_selected_release_catalogue(descriptor.fetch('asciidoc').fetch('attributes').fetch('dot-cli-catalogue-ref'),
                                   acceptance.fetch('dotRepository'))
end

catalogue_readme = File.join(root, 'DOT-Repository/README.md')
if File.file?(catalogue_readme) && selected_checkout?(root, 'DOT-Repository')
  catalogue = File.read(catalogue_readme)
  catalogue_text = catalogue
  standards = JSON.parse(File.read(File.join(root, 'DOT-Repository/Schema/models/ContractStandard.schema.json'))).fetch('enum')
  formats = JSON.parse(File.read(File.join(root, 'DOT-Repository/Schema/models/DataFormat.schema.json'))).fetch('enum')
  check_catalogue_enum_guidance(catalogue_text, standards, formats)
  (standards + formats).uniq.each do |value|
    changed = catalogue_text.sub(/Current catalogue Contracts use.*?(?=New to DOTs\?)/m) { |part| part.gsub("`#{value}`", '`omitted-value`') }
    begin
      check_catalogue_enum_guidance(changed, standards, formats)
    rescue RuntimeError
      next
    end
    raise "missing enum negative control accepted: #{value}"
  end
  verify_guidance_boundaries(catalogue, readiness_boundaries.map do |phrase|
    case phrase
    when 'official Contracts', 'source-derived Contracts', 'planning definitions and stubs'
      phrase.sub(/\A./, &:upcase)
    else
      phrase
    end
  end)
  snapshot_version = catalogue_snapshot_release(catalogue, root)
  verify_guidance_boundaries(catalogue, [
    "DOT-CLI v#{snapshot_version}", 'supported Linux-amd64 profile',
    'catalogue revision recorded in its release manifest',
    'This reporting task belongs to DOT-Design, not this standalone checkout'
  ])
else
  puts 'Optional catalogue README check requires the selected catalogue checkout; Antora guidance is still checked.'
end

authoring = File.read(File.join(root, 'DOT-Docs/modules/dot-cli/pages/authoring.adoc'))
['--contract-url', '--contract-sha256', 'does not prove that the URL is vendor-owned',
 'same verified operation/port menus', 'tag=url-create'].each do |text|
  raise "URL authoring boundary missing: #{text}" unless authoring.gsub(/\s+/, ' ').include?(text)
end
composition_authoring = File.read(File.join(root, 'DOT-Docs/modules/dot-cli/pages/composition-authoring.adoc'))
verify_guidance_boundaries(authoring, [
  'Use the selected CLI `v{dot-cli-release-version}` and its matching catalogue',
  'OpenAPI', 'AsyncAPI', 'Protobuf', 'GraphQL',
  '--contract-standard', 'omits it for GraphQL SDL',
  'dotx repository resolve Prometheus@3.15.1 --repository .',
  'dotx edit "$PROMETHEUS_JSON" --interactive',
  'no unaffected ID is regenerated', 'Draft creation is not promotion',
  'same native Huh forms for text', 'editable defaults, scrolling choices and confirmations',
  'Enter accepts a prefilled value', 'Ctrl-U clears the field',
  'Candidate publication offers *Write draft / Cancel*', 'defaulting to *Cancel*',
  'EOF or an incomplete form cannot authorize publication',
  'explained escaped line fallback',
  'type initial letters to filter immediately',
  'No `/` prefix is needed', 'Checkbox menus use Space', 'DOTX_NO_TUI=1'
])
verify_guidance_boundaries(composition_authoring, [
  'dotx compose new --from-dots --repository . --offline',
  'UNKNOWN is not verified',
  '`DOT-Repository/Compositions/my-monitoring/composition.yaml`',
  'native scrolling selector', 'with ↑/↓', 'DOTX_NO_TUI=1', 'ACCESSIBLE=1',
  'Names, paths, selections and confirmations all use the shared form interface',
  'Enter accepts it; Ctrl-U clears the field',
  'Draft publication uses *Write draft / Cancel* buttons',
  '*Cancel*: Enter alone does not authorize a write',
  'EOF or an incomplete form aborts without publishing or accepting defaults',
  'Original bytes remain authoritative',
  'the first 12 rows are not the whole catalogue',
  'cancellation creates no folders', 'explicit output\'s parent must already exist',
  'native Secret *references*', 'EXTERNAL_GATEWAY',
  'No lock is created', 'nothing is deployed'
])
verify_source_release_note(composition_authoring.gsub('{dot-cli-release-version}', selected_version), selected_version)
cli_diagnostics = File.read(File.join(root, 'DOT-Docs/modules/dot-cli/pages/diagnostics.adoc'))
verify_guidance_boundaries(cli_diagnostics, [
  'not* a new runtime JSON failure envelope',
  'COMPOSITION_INSTANCE_DEPLOY', 'COMPOSITION_WIRE_PROBE',
  'COMPOSITION_RESUME_STATE', 'COMPOSITION_UPGRADE_RESTORED',
  'same cache/configuration', 'single-DOT runtime commands'
])
%w[CONTRACT_CACHE_MISS COMPOSITION_NEW_TEMPLATE_SCHEMA COMPOSITION_NEW_TEMPLATE_LOCK
   COMPOSITION_NEW_OUTPUT_PARENT COMPOSITION_NEW_OUTPUT_LOCK COMPOSITION_NEW_PUBLISH
   COMPOSITION_NEW_RESOLUTION].each do |code|
  raise "creator recovery guidance missing: #{code}" unless composition_authoring.include?(code)
end
nav = File.read(File.join(root, 'DOT-Docs/modules/dot-cli/nav.adoc'))
raise 'composition authoring navigation missing' unless nav.include?('composition-authoring.adoc[')
route = File.read(File.join(root, 'DOT-Docs/modules/dot-design/partials/official-demo-route.adoc')).gsub(/\s+/, ' ')
verify_guidance_boundaries(route, [
  'xref:verification-and-examples.adoc#catalogue-readiness[',
  'the rehearsed chapters do not qualify every catalogue entry'
])
['pinned source CLI', 'supported Linux-amd64 profile', 'dotx version --verbose',
 'Modified worktree: false', 'binary SHA-256', 'fresh rehearsal'].each do |text|
  raise "source-freeze demo guidance missing: #{text}" unless route.include?(text)
end
raise 'obsolete source-only demo label' if route.include?('0.3.0-dev') || route.include?('not a published release')
contributor = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/contributor-guide.adoc'))
['push.recurseSubmodules=check', 'push.followTags=false', 'Graphviz 14.1.2',
 'fonts-croscore', 'do not discard'].each do |text|
  raise "release safety guidance missing: #{text}" unless contributor.include?(text)
end
trial = File.read(File.join(root, 'DOT-Docs/modules/dot-design/attachments/onboarding-trial-template.md'))
verify_guidance_boundaries(page, ['xref:attachment$onboarding-trial-template.md['])
verify_guidance_boundaries(trial, [
  'not enrolled', 'not measured', 'NOT RUN', 'Consent', 'intervention', 'cleanup'
])
resilience = File.read(File.join(root, 'DOT-Docs/modules/dot-design/pages/mare-poc-compositions.adoc'))
verify_guidance_boundaries(resilience, [
  '[#secure-api-resilience]', 'task testing:pocs:secure-api:resilience:live',
  'zero OPA pods', 'resource version', 'two recoveries', 'Keycloak outage/token-cache',
  'server-side UID precondition', 'Lost create confirmation'
])
broken_resume = "dotx compose apply example.yaml --dry-run --forward api=19080\n" +
                "dotx compose apply example.yaml --resume\n"
begin
  verify_reference_resume_forwards(broken_resume)
  raise 'missing-forward negative control was accepted'
rescue RuntimeError => error
  raise unless error.message == 'resume example loses recorded forwarding'
end
lifecycle_reference = File.read(File.join(root, 'DOT-Docs/modules/dot-design/partials/anchors-and-composition-content.adoc'))
verify_guidance_boundaries(lifecycle_reference, [
  'dotx stop reviewed-release --deployment helm --namespace monitoring',
  'Those two commands do not accept `--release`',
  '*native release plus namespace*', 'not a verified exclusive DOT/deployment association',
  'contains multiple Helm deployments', 'Helm uninstall has no UID precondition',
  '*all matching deployment IDs*', 'original DOT path and exact deployment ID',
  'Docker image consumer', 'Kubernetes/Helm provider', 'reviewed `EXTERNAL_GATEWAY`'
])
# Explicit broker DOTs use normal instance lifecycle; a network adapter does
# not infer infrastructure from an Edge. Reject the known retired claim, without
# treating token order as a general-purpose parser of English prohibitions.
def verify_broker_lifecycle_guidance(text)
  retired = 'Composition-owned gateways, ingresses, tunnels, and brokers require dedicated lifecycle adapters and remain unsupported.'
  if text.gsub(/\s+/, ' ').include?(retired)
    raise 'blanket broker lifecycle prohibition contradicts explicit endpoint instances'
  end
end
# Keep saved-receipt absence proof separate from unfinished launch recovery.
# Check concise safety boundaries and mutate each through the existing guard.
forward_absence_boundaries = [
  'matching Next source build', 'kernel signal-zero',
  'complete process-group absence (`ESRCH`)', 'PID lookup namespace',
  'A missing PID alone is insufficient', 'remaining group',
  'denied permission or uncertain identity refuses cleanup',
  'proof at final cleanup', 'saved mappings and native', 'Service/controller UID checks',
  'never signals an integer PID or numeric process group',
  'descendants that escaped it'
]
verify_guidance_boundaries(lifecycle_reference, forward_absence_boundaries)
verify_guidance_boundaries(lifecycle_reference, [
  'Unfinished launch evidence', 'prevents automatic cleanup/replacement',
  'Do not remove the marker just to retry',
  'There is no automatic reconciliation or adoption of an unfinished launch'
])
if defined?(reference) && reference
  verify_guidance_boundaries(reference, forward_absence_boundaries)
  verify_guidance_boundaries(reference, [
    'An unfinished marker', 'prevents automatic cleanup or replacement',
    'Removing a marker merely to retry is not a safe recovery procedure',
    'does not reconcile or adopt an unfinished launch automatically'
  ])
end
verify_broker_lifecycle_guidance(lifecycle_reference)
begin
  verify_broker_lifecycle_guidance('Composition-owned gateways, ingresses, tunnels, and brokers require dedicated lifecycle adapters and remain unsupported.')
  raise 'blanket broker prohibition negative control was accepted'
rescue RuntimeError => error
  raise unless error.message == 'blanket broker lifecycle prohibition contradicts explicit endpoint instances'
end
verify_broker_lifecycle_guidance('Composition-owned gateway adapters remain unsupported. Explicit broker DOTs use normal instance lifecycle.')
verify_broker_lifecycle_guidance('Composition-owned gateways, unlike explicitly selected brokers, remain unsupported.')
puts 'Adoption/editor/identity, readiness and outage guidance guards passed, including missing-boundary negative controls.'
