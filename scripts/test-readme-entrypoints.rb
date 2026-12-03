#!/usr/bin/env ruby
# README navigation checks only: no network, builds, deployment or model changes.
require 'uri'
require 'cgi'
require 'shellwords'

class ReadmeEntrypoints
  ROOT = File.expand_path('../..', __dir__)
  OPTIONAL = %w[DOT-CLI DOT-Repository].freeze
  DOCUMENTS = %w[
    README.md DOT-Domain/README.md DOT-CLI/README.md DOT-CLI/REFERENCE.md
    DOT-Docs/README.adoc DOT-Testing/README.md
    DOT-Repository/README.md DOT-Repository/DOTs/README.md
    DOT-Repository/Compositions/README.md
  ].freeze

  def check(condition, message)
    raise message unless condition
  end

  # A small documentation scanner, not a shell interpreter or model validator.
  # Keep offsets so execution context and claims are checked in their section.
  def code_blocks(text, path = '(in-memory README)')
    blocks = []
    opened = nil
    offset = 0
    text.each_line do |line|
      if opened
        if line.match?(/^ {0,3}#{Regexp.escape(opened[:marker][0])}{#{opened[:marker].length},}[ \t]*\r?$/)
          blocks << opened.merge(finish: offset + line.length)
          opened = nil
        else
          opened[:body] << line
        end
      elsif (match = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)/))
        opened = { marker: match[1], language: match[2].strip.downcase, body: '', start: offset }
      end
      offset += line.length
    end
    check !opened, "#{path}: unclosed code fence"
    blocks
  end

  def prose(text)
    result = text.dup
    code_blocks(text).reverse_each { |block| result[block[:start]...block[:finish]] = "\n" }
    result.gsub(/<!--.*?-->/m, '')
  end

  def plain(text)
    html_tags = /<\/?(?:a|p|div|span|strong|em|code|h[1-6]|details|summary|br|img|table|thead|tbody|tr|th|td)\b[^>]*>/i
    CGI.unescapeHTML(text.gsub(html_tags, '').gsub(/[*`_]/, '')).gsub(/\s+/, ' ').strip
  end

  def anchors(text)
    source = prose(text)
    duplicates = Hash.new(0)
    headings = source.scan(/^ {0,3}\#{1,6}\s+(.+?)(?:\s+\#+\s*)?$/).flatten.map do |heading|
      slug = CGI.unescapeHTML(heading.gsub(/\[([^\]]+)\]\([^)]*\)/, '\\1').gsub(/<[^>]+>/, ''))
                .downcase.gsub(/[^\p{L}\p{N}_\-\s]/, '').gsub(/\s/, '-')
      occurrence = duplicates[slug]
      duplicates[slug] += 1
      occurrence.zero? ? slug : "#{slug}-#{occurrence}"
    end
    explicit = source.scan(/<[a-z][^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>/i).flatten
    explicit += source.scan(/<a\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*>/i).flatten
    headings + explicit.map { |anchor| CGI.unescapeHTML(anchor) }
  end

  def missing_checkout?(path, present_checkouts: nil)
    present_checkouts ||= OPTIONAL.select { |name| File.file?(File.join(ROOT, name, 'README.md')) }
    OPTIONAL.any? do |name|
      child = File.join(ROOT, name)
      (path == child || path.start_with?(child + '/')) && !present_checkouts.include?(name)
    end
  end

  def check_links(path, text, documents: {})
    source = prose(text)
    targets = source.scan(/\]\(\s*(<[^>]+>|(?:\\.|[^\s)])+)/).flatten
    targets += source.scan(/\b(?:href|src)\s*=\s*["']([^"']+)["']/i).flatten
    definitions = source.scan(/^ {0,3}\[([^\]]+)\]:\s*(<[^>]+>|[^\s]+)/).to_h
    targets += definitions.values
    source.scan(/\[([^\]]+)\]\[([^\]]*)\]/).each do |label, reference|
      key = reference.empty? ? label : reference
      check definitions.keys.any? { |id| id.casecmp?(key) }, "#{path}: missing reference link #{key}"
    end
    targets.each do |raw|
      target = CGI.unescapeHTML(raw.delete_prefix('<').delete_suffix('>')).gsub(/\\([()])/, '\\1')
      next if target.match?(/\A(?:[a-z][a-z0-9+.-]*:|\/\/)/i)

      relative, fragment = target.split('#', 2)
      relative = URI::DEFAULT_PARSER.unescape(relative.split('?', 2).first.to_s)
      resolved = if relative.empty?
                   path
                 elsif relative.start_with?('/')
                   File.join(ROOT, relative.delete_prefix('/'))
                 else
                   File.expand_path(relative, File.dirname(path))
                 end
      next if missing_checkout?(resolved)

      exists = documents.key?(resolved) ? !documents[resolved].nil? : File.exist?(resolved)
      check exists, "#{path}: missing local link #{target}"
      next if fragment.to_s.empty? || !resolved.match?(/\.(?:md|markdown)\z/i)

      destination = documents.key?(resolved) ? documents[resolved] : File.read(resolved)
      check anchors(destination).include?(URI::DEFAULT_PARSER.unescape(fragment)), "#{path}: missing fragment #{target}"
    end
  end

  def expanded(text)
    depth = 0
    text.split(/(<\/?details\b[^>]*>)/i).filter_map do |part|
      if part.match?(/\A<details\b/i)
        depth += 1
        nil
      elsif part.match?(/\A<\/details\b/i)
        depth -= 1
        nil
      elsif depth.zero?
        part
      end
    end.join
  end

  def check_structure(path, text)
    code_blocks(text, path)
    stack = []
    prose(text).scan(/<\/?(?:details|summary)\b[^>]*>/i).each do |tag|
      case tag.downcase
      when /\A<details\b/
        check stack.empty? || !stack.last[:summary_open], "#{path}: details inside summary"
        stack << { summary: false, summary_open: false }
      when /\A<summary\b/
        check !stack.empty? && !stack.last[:summary], "#{path}: missing details or duplicate summary"
        stack.last[:summary] = true
        stack.last[:summary_open] = true
      when /\A<\/summary\b/
        check !stack.empty? && stack.last[:summary_open], "#{path}: unmatched summary closing tag"
        stack.last[:summary_open] = false
      when /\A<\/details\b/
        item = stack.pop
        check item && item[:summary] && !item[:summary_open], "#{path}: unmatched details or missing/unfinished summary"
      end
    end
    check stack.empty?, "#{path}: unclosed details section"
  end

  # Discover definitions, never maintain a parallel product/composition list.
  def catalogue_documents(definitions, categories = [])
    bundles = definitions.grep(%r{\ADOT-Repository/DOTs/.+/dot\.json\z})
    compositions = definitions.grep(%r{\ADOT-Repository/Compositions/.+/composition\.yaml\z})
    owners = (categories + bundles.map { |path| path.split('/')[2] }).uniq
    # Product navigation is documentation, discovered beside release folders.
    products = bundles.map { |path| File.join(File.dirname(File.dirname(path)), 'README.md') }
                      .select { |path| File.file?(File.join(ROOT, path)) }
    products + bundles.map { |path| File.join(File.dirname(path), 'README.md') } +
      compositions.map { |path| File.join(File.dirname(path), 'README.md') } +
      owners.map { |category| "DOT-Repository/DOTs/#{category}/README.md" }
  end

  def documents
    definitions = Dir.glob('DOT-Repository/{DOTs/**/dot.json,Compositions/**/composition.yaml}', base: ROOT)
    categories = Dir.glob('DOT-Repository/DOTs/*', base: ROOT).select { |path| File.directory?(File.join(ROOT, path)) }
                    .map { |path| File.basename(path) }
    (DOCUMENTS + catalogue_documents(definitions, categories)).uniq.sort
  end

  def shell_commands(text)
    code_blocks(text).select { |block| %w[bash sh shell console].include?(block[:language]) }.flat_map do |block|
      block[:body].gsub(/\\\r?\n\s*/, ' ').lines.filter_map do |line|
        command = line.strip.delete_prefix('$ ')
        next if command.empty? || command.start_with?('#')

        block.merge(command: command)
      end
    end.each_with_index.map { |command, index| command.merge(order: index) }
  end

  def execution_context?(text, command: nil, explicit_checkout: false, local_checkout: nil)
    normalized = plain(text)
    # Managed catalogue names are independent of cwd. Keep local paths and
    # path-bearing overrides subject to the existing checkout-context checks.
    managed_context = normalized.match?(/\bmanaged snapshot\b/i) &&
                      normalized.match?(/\bno manual clone\b|\bany (?:working )?directory\b/i)
    if managed_context && command&.match?(/\Adotx compose (?:validate|topology|apply|status|destroy) [a-zA-Z0-9][a-zA-Z0-9_-]*(?: --(?:locked|dry-run)| --forward [a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+=\d+)*\z/)
      return true
    end
    required = if command&.match?(/\Atask\s+(?:demo\b|testing:|docs:)/) || command&.include?('DOT-Repository/')
                 'DOT-Design'
               elsif command&.match?(%r{\b(?:DOTs|Compositions)/})
                 'DOT-Repository'
               end
    contexts = normalized.scan(/\b(?:from|inside|within|in|at|cwd|directory)\b.{0,100}?\b(DOT-Design|DOT-Repository|catalogue|catalog|repository|project)\b.{0,35}?\b(?:checkout|root)\b/i).flatten
    return true if contexts.any? do |name|
      kind = case name.downcase
             when 'dot-design' then 'DOT-Design'
             when 'dot-repository', 'catalogue', 'catalog' then 'DOT-Repository'
             end
      kind ||= local_checkout unless explicit_checkout
      (!explicit_checkout || kind) && (!required || !kind || kind == required)
    end
    return false if explicit_checkout

    (normalized.match?(/\b(?:from|in|at)\s+this\s+(?:standalone\s+)?checkout\b/i) &&
      (!required || !local_checkout || required == local_checkout)) ||
      text.match?(/^\s*(?:\$\s+)?cd\s+(?!-\s*$)\S+/)
  end

  def section_info(text, offset)
    masked = text.dup
    code_blocks(text).reverse_each do |block|
      masked[block[:start]...block[:finish]] = masked[block[:start]...block[:finish]].gsub(/[^\n]/, ' ')
    end
    masked.gsub!(/<!--.*?-->/m) { |comment| comment.gsub(/[^\n]/, ' ') }
    preamble = { level: 0, title: '', start: 0, body: 0, finish: text.length }
    headings = [preamble]
    stack = [preamble]
    position = 0
    masked.each_line do |line|
      if (match = line.match(/^ {0,3}(\#{1,6})\s+(.+)/))
        level = match[1].length
        stack.pop[:finish] = position while stack.last[:level] >= level
        heading = { level: level, title: plain(match[2]), start: position,
                    body: position + line.length, finish: text.length }
        headings << heading
        stack << heading
      end
      position += line.length
    end
    ancestors = headings.select { |heading| heading[:start] <= offset && heading[:finish] > offset }
    current = ancestors.last
    current.merge(title: ancestors.map { |heading| heading[:title] }.reject(&:empty?).join(' / '),
                  text: text[current[:start]...current[:finish]], ancestors: ancestors, headings: headings)
  end

  def command_context?(text, block, path)
    info = section_info(text, block[:start])
    local_checkout = path.include?('/DOT-Repository/') ? 'DOT-Repository' : 'DOT-Design'
    body_before = block[:body].gsub(/\\\r?\n\s*/, ' ').split(block[:command], 2).first.to_s
    local = text[info[:body]...block[:start]] + body_before
    return true if execution_context?(local, command: block[:command], local_checkout: local_checkout)

    info[:ancestors][0...-1].reverse.any? do |ancestor|
      first_child = info[:headings].find { |heading| heading[:start] >= ancestor[:body] && heading[:start] < ancestor[:finish] && heading[:level] > ancestor[:level] }
      introductory = text[ancestor[:body]...(first_child&.fetch(:start) || ancestor[:finish])]
      global = ancestor[:level] <= 1
      next false if global && !plain(introductory).match?(/\ball (?:the )?commands\b|\bthroughout (?:this|the) (?:guide|README|document)\b/i)

      execution_context?(introductory, command: block[:command], explicit_checkout: global, local_checkout: local_checkout)
    end
  end

  def preview?(command)
    command.match?(/(?:\A|\s)--dry-run(?:\s|\z)/)
  end

  def check_preview_claims(path, text)
    plain(prose(text)).split(/(?<=[.!?])\s+/).each do |sentence|
      next unless sentence.match?(/\b(?:preview|dry[ -]run|rendering|validation|resolved composition)\b.{0,80}\b(?:verif(?:y|ies)|proves?|confirms?|guarantees?|certif(?:y|ies)|checks?)\b.{0,70}\b(?:live|running|readiness|healthy|reachable|reachability|API|response)/i)
      next if sentence.match?(/\b(?:not|never|cannot|can't|doesn't|without)\b/i)

      raise "#{path}: preview falsely claims live verification"
    end
  end

  def cleanup_matches?(deploy, cleanup)
    deploy_args = Shellwords.split(deploy)
    deploy_args.delete('--detach') if deploy_args[1] == 'run'
    cleanup_args = Shellwords.split(cleanup)
    composition = deploy_args[1] == 'compose'
    target_index = composition ? 3 : 2
    return false unless cleanup_args[0..(target_index - 1)] == (composition ? %w[dotx compose destroy] : %w[dotx destroy])
    return false unless deploy_args[target_index] == cleanup_args[target_index]

    %w[--name --deployment].all? do |flag|
      selected = flag_value(deploy_args, flag)
      !selected || flag_value(cleanup_args, flag) == selected
    end
  rescue ArgumentError
    false
  end

  def flag_value(arguments, flag)
    index = arguments.index(flag)
    return arguments[index + 1] if index

    arguments.find { |argument| argument.start_with?("#{flag}=") }&.split('=', 2)&.last
  end

  def managed_run?(command)
    command.match?(/\Adotx\s+run\b.*\s--detach(?:\s|\z)/)
  end

  def check_walkthrough(path, text, preview_boundaries: true)
    commands = shell_commands(text)
    commands.each do |block|
      command = block[:command]
      next unless command.match?(/\Adotx\s+(?:repository|validate|compose)\b|\Atask\s+(?!-)/) || managed_run?(command)

      check command_context?(text, block, path), "#{path}: command lacks checkout/cwd execution context: #{command}"
    end
    deploys = commands.select { |block| managed_run?(block[:command]) || block[:command].match?(/\Adotx\s+compose\s+apply\b/) }
    deploys.reject { |block| preview?(block[:command]) }.each do |block|
      check commands.any? { |cleanup| cleanup[:order] > block[:order] && cleanup_matches?(block[:command], cleanup[:command]) }, "#{path}: live deployment lacks later matching cleanup"
    end
    live_tasks = commands.any? do |block|
      block[:command].match?(/\Atask\s+(?:demo(?:\s|$)|testing:[\w:-]*(?::live|:present)(?:\s|$|:))/)
    end
    if live_tasks
      description = plain(prose(text))
      check description.match?(/\b(?:always|automatic(?:ally)?|owned|Enter|Ctrl-C|signal|trap)\b.{0,100}\b(?:cleanup|cleans? up|destroys?|removes?)\b|\b(?:cleanup|cleans? up|destroys?)\b.{0,60}\b(?:automatic(?:ally)?|owned|even if|on failure)\b|\beach (?:cycle|run)\b[^.]*\b(?:destroys?|cleans? up)\b/i), "#{path}: live task lacks documented owned/automatic cleanup"
    end
    return unless preview_boundaries

    deploys.select { |block| preview?(block[:command]) }.each do |block|
      info = section_info(text, block[:start])
      # A real live quickstart can preview first, then deploy/check/destroy.
      next if deploys.any? { |other| !preview?(other[:command]) && section_info(text, other[:start])[:start] == info[:start] }

      context = plain(prose(info[:text]))
      check info[:title].match?(/\b(?:inspect|preview)\b/i), "#{path}: preview-only walkthrough is misleadingly labeled"
      check context.match?(/\bno\s+(?:(?:runtime|live)\s+)?(?:resources|workloads|services)|\b(?:do|does)\s+not\s+(?:create|start|deploy)\b|\b(?:creates?|starts?)\s+no\s+(?:runtime\s+)?(?:resources|workloads|services)/i), "#{path}: preview must state no runtime resources are created"
      check context.match?(/\bno\s+(?:(?:runtime|workload)\s+)?cleanup|\bcleanup\s+(?:is\s+)?(?:not\s+(?:needed|required)|unnecessary)|\bnothing\s+to\s+(?:clean|destroy)/i), "#{path}: preview must state no cleanup is required"
      check_preview_claims(path, info[:text])
    end
  end

  # The documentation module has an AsciiDoc README. Adapt its local links and
  # source blocks to the same checks; Antora remains the full AsciiDoc authority.
  def adoc_readme(text)
    check text.scan(/^----\s*$/).length.even?, 'AsciiDoc README: unclosed source block'
    text.gsub(/^\[source,(\w+)[^\n]*\]\s*\n----\s*\n(.*?)^----\s*$/m) do
      "```#{Regexp.last_match(1)}\n#{Regexp.last_match(2)}```\n"
    end.gsub(/^(={1,6})\s+/) { "#{'#' * Regexp.last_match(1).length} " }
        .gsub(/(?<![\w:\/])(?:link:)?((?:\.{1,2}\/)?[\w.\/-]+\.(?:adoc|md)(?:#[\w-]+)?)\[([^\]]*)\]/) do
          "[#{Regexp.last_match(2)}](#{Regexp.last_match(1)})"
        end
  end

  def check_document(path, text)
    check text.is_a?(String), "#{path}: adjacent/ownership README missing"
    source = path.end_with?('.adoc') ? adoc_readme(text) : text
    check_links(path, source)
    check_structure(path, source)
    return if path.end_with?('/REFERENCE.md')

    catalogue = path.include?('/DOT-Repository/DOTs/') || path.include?('/DOT-Repository/Compositions/')
    check_walkthrough(path, source, preview_boundaries: catalogue)
  end

  def test_local_links_and_expandable_sections
    documents.each do |relative|
      path = File.join(ROOT, relative)
      next if missing_checkout?(path)

      check_document(path, File.file?(path) ? File.read(path) : nil)
    end
  end

  def test_first_actions_remain_visible_without_expanding_reference_material
    root = plain(expanded(File.read(File.join(ROOT, 'README.md'))))
    check root.include?('task demo') && root.include?('task testing:demo'), 'visible demo and qualification routes missing'
    check root.match?(/not production readiness/i), 'visible production-readiness boundary missing'
    check root.match?(/does not leave (?:the )?(?:presenter )?services running/i), 'visible no-kept-services boundary missing'
    check !root.match?(/validate · lock · plan|validate\/plan\/dry-run/), 'retired command in overview'

    domain = expanded(File.read(File.join(ROOT, 'DOT-Domain/README.md')))
    ['<!-- BEGIN A4 DOMAIN DIAGRAM -->', '<!-- BEGIN GENERATED DOT EXAMPLE -->',
     'mvn -pl DOT-Domain test'].each do |text|
      check domain.include?(text), "visible Domain introduction missing: #{text}"
    end

    cli_path = File.join(ROOT, 'DOT-CLI/README.md')
    return unless File.file?(cli_path)

    cli = expanded(File.read(cli_path))
    visible_anchors = anchors(cli)
    check visible_anchors.include?('install') && visible_anchors.include?('contribute') &&
      visible_anchors.index('install') < visible_anchors.index('contribute'), 'install must precede contributor setup'
    check plain(cli).include?('manifest-pinned catalogue'), 'CLI catalogue compatibility entry point missing'
    check cli.match?(/\]\(REFERENCE\.md#commands\)/), 'CLI command reference route missing'
    check anchors(File.read(cli_path)).count('install') == 1, 'duplicate installation entry points'
  end

  def test_full_cli_reference_preserves_commands_and_canonical_installation_route
    reference_path = File.join(ROOT, 'DOT-CLI/REFERENCE.md')
    return unless File.file?(reference_path)

    reference = File.read(reference_path)
    %w[repository new edit inspect validate compose login run ps start stop status destroy tool version].each do |command|
      check reference.include?("dotx #{command}"), "missing reference for #{command}"
    end
    %w[new validate inspect lock topology apply status probe destroy].each do |command|
      check reference.include?("dotx compose #{command}"), "missing composition reference for #{command}"
    end
    # Executable release-doc tests verify the selected filename in the canonical
    # installer. Keep the reference linked to it instead of duplicating commands.
    installation_route = 'https://mare-eu-project.github.io/DOT-Docs/DOT-Design/next/dot-design/getting-started.html#_install_the_released_cli'
    linked = ->(text) { text.include?("(#{installation_route})") }
    check linked.call(reference), 'canonical binary installation route missing'
    reject_control('missing canonical binary installation route') do
      check linked.call(reference.gsub(installation_route, '')), 'canonical binary installation route missing'
    end
    check !reference.include?('connects stable anchor UUIDs'), 'obsolete Anchor identity guidance'
  end

  def test_released_authoring_keeps_setup_and_publication_boundaries_visible
    cli_path = File.join(ROOT, 'DOT-CLI/README.md')
    if File.file?(cli_path)
      cli = plain(expanded(File.read(cli_path)))
      warning = cli.index(/Use the \d+\.\d+\.\d+ CLI and its manifest-pinned catalogue/i)
      command = cli.index(/dotx (?:compose new --from-dots|edit \S+ --interactive)/)
      check warning && command && warning < command, 'guided commands need earlier matching-release and catalogue context'
      ['matching DOT-Repository checkout root', 'dotx version --verbose', 'dotx validate .'].each do |text|
        check cli.include?(text), "source-authoring setup or safety boundary missing: #{text}"
      end
      check cli.match?(/no (?:workload |runtime )?cleanup.{0,40}draft-only/i) &&
        cli.match?(/no (?:services|workloads) were started|without.{0,80}starting workloads/i), 'draft-only no-runtime/cleanup boundary missing'
    end

    compositions_path = File.join(ROOT, 'DOT-Repository/Compositions/README.md')
    return unless File.file?(compositions_path)

    compositions = plain(File.read(compositions_path))
    check compositions.match?(/draft.{0,60}not.{0,30}complete catalogue contribution/i), 'draft publication boundary missing'
    [/dotx compose lock\s+<composition.yaml>/, /adjacent README/i,
     /dotx compose topology\s+<composition.yaml>\s+--write/, /task ci/].each do |step|
      check compositions.match?(step), "composition publication step missing: #{step}"
    end
  end

  def test_complete_domain_generated_regions_remain_available
    text = File.read(File.join(ROOT, 'DOT-Domain/README.md'))
    { 'A4 DOMAIN DIAGRAM' => 'mermaid', 'COMPLETE DOMAIN DIAGRAM' => 'mermaid', 'GENERATED DOT EXAMPLE' => 'json' }.each do |region, language|
      opening = "<!-- BEGIN #{region} -->"
      closing = "<!-- END #{region} -->"
      check text.scan(opening).length == 1 && text.scan(closing).length == 1, "Domain generated region missing/duplicated: #{region}"
      body = text.split(opening, 2).last.split(closing, 2).first
      check code_blocks(body).any? { |block| block[:language] == language && !block[:body].strip.empty? }, "Domain generated content removed: #{region}"
    end
  end

  def reject_control(label)
    yield
    raise "negative control accepted: #{label}"
  rescue RuntimeError => error
    raise if error.message == "negative control accepted: #{label}"
  end

  def test_navigation_guard_rejects_missing_files_and_fragments
    # The negative controls use in-memory text; no repository files are mutated.
    path = File.join(ROOT, 'README.md')
    destination = File.join(ROOT, 'readme-guard-memory.md')
    documents = { path => "## Local section\n", destination => "## Renamed heading\n<a id=\"stable-old-anchor\"></a>\n<a name='legacy-name'></a>\n" }
    ['missing-readme-target.md', '#missing-readme-heading', 'readme-guard-memory.md#missing-fragment'].each do |target|
      reject_control(target) { check_links(path, "[missing](#{target})", documents: documents) }
    end
    check_links(path, '[same](#local-section) [stable](readme-guard-memory.md#stable-old-anchor) <a href="readme-guard-memory.md#legacy-name">HTML</a>', documents: documents)
    commented = { path => '<!-- <a id="not-rendered"></a> -->' }
    reject_control('commented-out anchor') { check_links(path, '[missing](#not-rendered)', documents: commented) }
    reject_control('undefined reference') { check_links(path, '[label][missing-reference]', documents: documents) }
    check_links(path, "[label][reference]\n[reference]: readme-guard-memory.md#stable-old-anchor", documents: documents)
    check anchors("## A simple, complete `dot.json`\n") == ['a-simple-complete-dotjson'], 'incorrect heading normalization'
    check anchors("## Repeat\n## Repeat\n") == %w[repeat repeat-1], 'duplicate heading fragments must be disambiguated'
  end

  def test_recursive_discovery_and_walkthrough_negative_controls
    paths = catalogue_documents(%w[
      DOT-Repository/DOTs/new-owner/deep/new-product/dot.json
      DOT-Repository/Compositions/group/nested-case/composition.yaml
      DOT-Repository/DOTs/ignored/dot.json.backup
    ])
    check paths.sort == %w[DOT-Repository/DOTs/new-owner/deep/new-product/README.md
                          DOT-Repository/DOTs/new-owner/README.md
                          DOT-Repository/Compositions/group/nested-case/README.md].sort,
          'recursive definition/ownership README discovery is incomplete'
    reject_control('missing adjacent README') { check_document('(new definition README)', nil) }
    preview = <<~MARKDOWN
      # Example
      ## Inspect and preview
      Run from the standalone DOT-Repository checkout root.
      ```bash
      dotx validate DOTs/external/Example
      dotx run --detach DOTs/external/Example --deployment docker --dry-run
      ```
      These commands create no runtime resources; no cleanup is required.
      A preview does not prove live API readiness.
    MARKDOWN
    check_walkthrough('(valid preview)', preview)
    {
      'missing cwd' => preview.sub('Run from the standalone DOT-Repository checkout root.', ''),
      'misleading quickstart' => preview.sub('Inspect and preview', 'Quickstart'),
      'false preview acceptance' => preview.sub('A preview does not prove live API readiness.', 'A preview proves live API readiness.'),
      'missing preview cleanup boundary' => preview.sub('; no cleanup is required', ''),
      'missing preview resource boundary' => preview.sub('These commands create no runtime resources; ', '')
    }.each { |label, text| reject_control(label) { check_walkthrough(label, text) } }
    live = <<~MARKDOWN
      # Example live walkthrough
      Run from the DOT-Repository checkout root.
      ```sh
      dotx run --detach DOTs/external/Example --deployment docker --name my-example
      dotx destroy DOTs/external/Example --deployment docker --name my-example
      ```
    MARKDOWN
    check_walkthrough('(valid live)', live)
    reject_control('missing live cleanup') { check_walkthrough('(live)', live.sub(/^dotx destroy.*\n/, '')) }
    reject_control('wrong live cleanup owner') { check_walkthrough('(live)', live.sub(/destroy(.*)my-example/, 'destroy\\1foreign-example')) }
    equals_flags = live.gsub('--name my-example', '--name=my-example').gsub('--deployment docker', '--deployment=docker')
    check_walkthrough('(equals-style flags)', equals_flags)
    reject_control('wrong equals-style cleanup owner') { check_walkthrough('(live)', equals_flags.sub(/destroy(.*)my-example/, 'destroy\\1foreign-example')) }
    reject_control('live task cleanup') { check_walkthrough('(task)', "From the DOT-Design checkout root.\n```bash\ntask demo\n```\n") }
    ["```bash\necho test\n", "~~~sh\necho test\n```\n", '<details>missing summary</details>',
     '<details><summary>one</summary><summary>two</summary></details>', '</details>',
     '<details><summary>unclosed</details>'].each do |text|
      reject_control('malformed Markdown structure') { check_structure('(structure)', text) }
    end
    check_structure('(nested)', '<details open><summary>one</summary><details><summary>two</summary>body</details></details>')
    check_structure('(AsciiDoc source)', adoc_readme("= Docs\n[source,bash]\n----\necho test\n----\n"))
    check adoc_readme('link:modules/dot-design/pages/contributor-guide.adoc[guide]') ==
      '[guide](modules/dot-design/pages/contributor-guide.adoc)', 'AsciiDoc link macro lost part of its path'
    reject_control('AsciiDoc missing local link') do
      check_links(File.join(ROOT, 'DOT-Docs/README.adoc'),
                  adoc_readme('link:modules/dot-design/pages/missing-review-fixture.adoc[missing]'))
    end
    reject_control('AsciiDoc source fence') { adoc_readme("[source,bash]\n----\necho test\n") }
  end

  def test_managed_catalogue_context_does_not_authorize_local_paths
    managed = <<~MARKDOWN
      # Managed catalogue
      Normal catalogue use needs no manual clone. Named compositions use a managed snapshot.
      ```bash
      dotx compose validate monitoring --locked
      dotx compose apply monitoring --dry-run --forward provider/query=19040
      dotx compose apply monitoring --forward provider/query=19040
      dotx compose status monitoring
      dotx compose destroy monitoring
      ```
    MARKDOWN
    check_walkthrough('(managed catalogue)', managed, preview_boundaries: false)
    ['monitoring.yaml', './monitoring', 'Compositions/monitoring/composition.yaml',
     'monitoring --repository .', 'monitoring --lock custom.lock.json'].each do |selection|
      reject_control('managed prose cannot authorize cwd-dependent selection') do
        check_walkthrough('(local file)', managed.sub('validate monitoring --locked', "validate #{selection} --locked"), preview_boundaries: false)
      end
    end
    ['query=19040', '/provider/query=19040', 'provider/query/extra=19040', 'provider/../query=19040'].each do |forward|
      reject_control('managed forwarding must be a direct safe Connector selector') do
        check_walkthrough('(invalid forward)', managed.sub('provider/query=19040', forward), preview_boundaries: false)
      end
    end
    reject_control('managed commands still need access context') do
      check_walkthrough('(missing managed context)', managed.sub('Normal catalogue use needs no manual clone. Named compositions use a managed snapshot.', ''), preview_boundaries: false)
    end
  end

  def test_optional_private_checkouts_remain_optional
    OPTIONAL.each do |name|
      path = File.join(ROOT, name, 'README.md')
      check missing_checkout?(path, present_checkouts: []), "absent private checkout became a publication dependency: #{name}"
      check !missing_checkout?(path, present_checkouts: [name]), "present private checkout was skipped: #{name}"
    end
    check !missing_checkout?(File.join(ROOT, 'DOT-Domain/README.md'), present_checkouts: []), 'public model documentation must remain checked'
  end

  def test_sibling_section_cwd_cannot_authorize_presenter
    text = <<~MARKDOWN
      # Example
      ## Catalogue inspection
      Run from the DOT-Repository checkout root.
      ```bash
      dotx repository list --repository .
      ```
      ## Present the composition
      ```bash
      task testing:pocs:present:secure-api
      ```
      The harness owns automatic cleanup of its resources.
    MARKDOWN
    reject_control('unrelated earlier checkout context') { check_walkthrough('(sibling cwd)', text) }
    corrected = text.sub("## Present the composition\n", "## Present the composition\nRun from the DOT-Design checkout root.\n")
    check_walkthrough('(local presenter cwd)', corrected)
    global = <<~MARKDOWN
      # Example
      All commands run from the DOT-Design checkout root.
      ## Present the composition
      ```bash
      task testing:pocs:present:secure-api
      ```
      The harness owns automatic cleanup of its resources.
    MARKDOWN
    check_walkthrough('(explicit global cwd)', global)
    reject_control('wrong global checkout for presenter') { check_walkthrough('(global cwd)', global.sub('DOT-Design', 'DOT-Repository')) }
    nested = <<~MARKDOWN
      # Example
      ## Catalogue workflow
      Run from the DOT-Repository checkout root.
      ### Inspect a definition
      ```bash
      dotx validate DOTs/external/Example
      ```
    MARKDOWN
    check_walkthrough('(inherited parent section cwd)', nested)
  end

  def test_cleanup_must_follow_its_deployment
    text = <<~MARKDOWN
      # Example
      Run from the DOT-Repository checkout root.
      ```bash
      dotx destroy DOTs/external/Example --deployment docker --name my-example
      dotx run --detach DOTs/external/Example --deployment docker --name my-example
      ```
    MARKDOWN
    reject_control('cleanup before deployment') { check_walkthrough('(cleanup order)', text) }
    check_walkthrough('(post-deployment cleanup)', text.sub("```\n", "dotx destroy DOTs/external/Example --deployment docker --name my-example\n```\n"))
  end

  def test_preview_boundaries_can_precede_commands
    text = <<~MARKDOWN
      # Example
      ## Inspect and preview
      Run from the DOT-Repository checkout root.
      These commands create no runtime resources; no cleanup is required.
      A preview does not prove live API readiness.
      ```bash
      dotx run --detach DOTs/external/Example --deployment docker --dry-run
      ```
    MARKDOWN
    check_walkthrough('(preceding preview boundaries)', text)
    reject_control('false preceding preview claim') do
      check_walkthrough('(false preceding claim)', text.sub('does not prove', 'proves'))
    end
  end
end

checks = ReadmeEntrypoints.new
checks.test_local_links_and_expandable_sections
checks.test_first_actions_remain_visible_without_expanding_reference_material
checks.test_full_cli_reference_preserves_commands_and_canonical_installation_route
checks.test_released_authoring_keeps_setup_and_publication_boundaries_visible
checks.test_complete_domain_generated_regions_remain_available
checks.test_navigation_guard_rejects_missing_files_and_fragments
checks.test_recursive_discovery_and_walkthrough_negative_controls
checks.test_optional_private_checkouts_remain_optional
checks.test_sibling_section_cwd_cannot_authorize_presenter
checks.test_cleanup_must_follow_its_deployment
checks.test_preview_boundaries_can_precede_commands
puts 'Recursive README entry points, execution/preview/cleanup boundaries, navigation, structure and reference preservation passed, including in-memory negative controls.'
