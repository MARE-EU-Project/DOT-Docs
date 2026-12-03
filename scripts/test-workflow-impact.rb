#!/usr/bin/env ruby
# Regression checks of real workflow path filters, not a production CI selector.
require 'yaml'

root = File.expand_path('../..', __dir__)
runtime_workflows = %w[kubernetes-helm-runtime-e2e.yml wasm-runtime-e2e.yml
                       vagrant-wasm-runtime-isolation.yml multi-service-runtime-isolation.yml
                       contract-active-probes.yml external-dots.yml]
workflows = runtime_workflows.to_h do |name|
  [name, YAML.load_file(File.join(root, '.github/workflows', name), aliases: true)]
end

def triggered?(workflow, event, path)
  events = workflow.fetch('on') { workflow.fetch(true) }
  patterns = events.fetch(event).fetch('paths')
  # Ruby's native pathname glob treats terminal ** as a single component.
  # **/* is its recursive-directory equivalent, including direct child files.
  patterns.any? do |pattern|
    raise 'ordered negative path filters need an explicit regression update' if pattern.start_with?('!')
    File.fnmatch?(pattern.sub(%r{/\*\*\z}, '/**/*'), path, File::FNM_PATHNAME | File::FNM_DOTMATCH)
  end
end

def check_impact(workflows, event)
  demo_paths = %w[DOT-Testing/e2e/demo/assets.sh DOT-Testing/e2e/demo/preflight-helpers.sh
                  DOT-Testing/e2e/demo/guided.py DOT-Testing/e2e/demo/nested/example.sh]
  demo_paths.each do |path|
    workflows.each do |name, workflow|
      expected = name == 'kubernetes-helm-runtime-e2e.yml'
      raise "unexpected demo-only CI impact: #{name} #{event} #{path}" unless triggered?(workflow, event, path) == expected
    end
  end
  %w[DOT-Testing/e2e/lib/poc-lifecycle.sh DOT-Testing/e2e/lib/test-poc-lifecycle.py
     DOT-CLI DOT-Repository Taskfile.yaml].each do |path|
    workflows.each do |name, workflow|
      # The introductory Docker quickstart does not use the PoC lifecycle.
      next if name == 'external-dots.yml' && path.start_with?('DOT-Testing/e2e/lib/')
      raise "shared safety gate missing: #{name} #{event} #{path}" unless triggered?(workflow, event, path)
    end
  end
  %w[DOT-Testing/e2e/poc-wave/preflight.sh
     DOT-Testing/e2e/poc10-secure-capability-exposure/resilience.sh].each do |path|
    raise "secure-API gate missing: #{event} #{path}" unless triggered?(workflows.fetch('kubernetes-helm-runtime-e2e.yml'), event, path)
  end
end

%w[push pull_request].each do |event|
  check_impact(workflows, event)
  [
    ->(copy) { (copy.fetch('wasm-runtime-e2e.yml')['on'] || copy.fetch('wasm-runtime-e2e.yml')[true]).fetch(event).fetch('paths') << 'DOT-Testing/e2e/demo/**' },
    ->(copy) { (copy.fetch('contract-active-probes.yml')['on'] || copy.fetch('contract-active-probes.yml')[true]).fetch(event).fetch('paths').delete('DOT-Testing/e2e/lib/**') },
    ->(copy) { (copy.fetch('kubernetes-helm-runtime-e2e.yml')['on'] || copy.fetch('kubernetes-helm-runtime-e2e.yml')[true]).fetch(event).fetch('paths').delete('DOT-Testing/e2e/demo/**') }
  ].each do |mutate|
    copy = Marshal.load(Marshal.dump(workflows))
    mutate.call(copy)
    begin
      check_impact(copy, event)
    rescue RuntimeError
      next
    end
    raise 'broken workflow-impact negative control accepted'
  end
end
%w[assets.sh preflight-helpers.sh].each do |name|
  raise "missing demo helper #{name}" unless File.file?(File.join(root, 'DOT-Testing/e2e/demo', name))
end
%w[demo-assets.sh demo-preflight.sh].each do |name|
  raise 'demo helper returned to broad shared lifecycle path' if File.exist?(File.join(root, 'DOT-Testing/e2e/lib', name))
end
puts 'Demo-only CI impact and shared lifecycle safety filters passed, including negative controls.'

# Path filters still trigger the full safety workflows. Only a separate,
# exact-tree comparison may omit live jobs; docs and catalogue checks remain.
workflows.each do |name, workflow|
  jobs = workflow.fetch('jobs')
  raise "missing exact-tree scope authority: #{name}" unless jobs.fetch('scope').fetch('uses') == './.github/workflows/change-scope.yml'
  jobs.each do |id, job|
    next if id == 'scope'
    raise "live/conformance job bypasses scope: #{name}/#{id}" unless Array(job.fetch('needs')).include?('scope')
    next if name == 'external-dots.yml'
    raise "missing conservative live condition: #{name}/#{id}" unless job.fetch('if').include?("needs.scope.outputs.live_required != 'false'")
  end
  %w[push pull_request].each do |event|
    %w[.github/workflows/change-scope.yml scripts/ci-change-scope.py].each do |path|
      raise "classifier change dropped safety workflow: #{name} #{path}" unless triggered?(workflow, event, path)
    end
  end
end
docs = YAML.load_file(File.join(root, '.github/workflows/docs-pages.yml'), aliases: true)
%w[DOT-CLI DOT-Repository].each do |path|
  raise "documentation child change cannot publish docs: #{path}" unless triggered?(docs, 'push', path)
end
puts 'Verified documentation-only submodule scope retains documentation/conformance; unknown changes retain full live gates.'

# Persistent runners can retain an older child checkout even when the parent
# gitlink advances. Documentation must inspect the recorded source revisions.
def check_documentation_sources(workflow)
  steps = workflow.fetch('jobs').fetch('publish').fetch('steps')
  gate = steps.index { |step| step['run'] == 'task ci:docs' }
  raise 'documentation gate missing' unless gate

  resolver = steps.index { |step| step['id'] == 'refs' }
  raise 'documentation source resolver missing' unless resolver && resolver < gate

  { 'DOT-CLI' => 'cli', 'DOT-Repository' => 'repository' }.each do |child, output|
    command = "#{output}=$(git rev-parse HEAD:#{child})"
    raise "documentation must resolve parent gitlink: #{child}" unless steps[resolver].fetch('run').include?(command)

    matches = steps.each_index.select { |index| steps[index].fetch('with', {})['path'] == child }
    raise "documentation source checkout missing/duplicated: #{child}" unless matches.length == 1

    index = matches.first
    step = steps[index]
    options = step.fetch('with')
    raise "documentation must check out pinned child before validation: #{child}" unless
      resolver < index && index < gate && step.fetch('uses', '').start_with?('actions/checkout@') &&
      options['repository'] == "MARE-EU-Project/#{child}" &&
      options['ref'] == "${{ steps.refs.outputs.#{output} }}" &&
      options['token'] == '${{ secrets.MARE_READ_ONLY_TOKEN }}' && options['persist-credentials'] == false
  end
end

check_documentation_sources(docs)
[
  ->(copy) { copy['jobs']['publish']['steps'].reject! { |step| step.fetch('with', {})['path'] == 'DOT-Repository' } },
  ->(copy) { copy['jobs']['publish']['steps'].find { |step| step.fetch('with', {})['path'] == 'DOT-CLI' }['with']['ref'] = 'main' },
  ->(copy) { copy['jobs']['publish']['steps'].find { |step| step['id'] == 'refs' }['run'].sub!('HEAD:DOT-Repository', 'main:DOT-Repository') },
  ->(copy) { copy['jobs']['publish']['steps'].find { |step| step.fetch('with', {})['path'] == 'DOT-CLI' }['with']['persist-credentials'] = true },
  ->(copy) {
    steps = copy['jobs']['publish']['steps']
    steps << steps.delete_at(steps.index { |step| step.fetch('with', {})['path'] == 'DOT-Repository' })
  }
].each do |mutate|
  copy = Marshal.load(Marshal.dump(docs))
  mutate.call(copy)
  begin
    check_documentation_sources(copy)
  rescue RuntimeError
    next
  end
  raise 'broken documentation-source negative control accepted'
end
puts 'Documentation checks use exact parent-pinned children, including stale/missing checkout negative controls.'

tutorial_conformance = YAML.load_file(File.join(root, '.github/workflows/dot-repository-conformance.yml'), aliases: true)
%w[push pull_request].each do |event|
  raise "shared quickstart must trigger tutorial failure checks: #{event}" unless
    triggered?(tutorial_conformance, event, 'DOT-Docs/modules/dot-design/attachments/quickstart/prometheus.sh')
  %w[commands.sh local-prometheus.yaml dashboard-additions.yaml].each do |name|
    path = "DOT-Docs/modules/dot-design/attachments/tutorial/#{name}"
    raise "tutorial commands must trigger executable acceptance: #{event} #{path}" unless triggered?(tutorial_conformance, event, path)
    raise "tutorial commands must trigger live acceptance: #{event} #{path}" unless
      triggered?(workflows.fetch('kubernetes-helm-runtime-e2e.yml'), event, path)
  end
  copy = Marshal.load(Marshal.dump(tutorial_conformance))
  (copy['on'] || copy[true]).fetch(event).fetch('paths').delete('DOT-Docs/modules/dot-design/attachments/tutorial/**')
  raise 'missing tutorial-acceptance filter negative control accepted' if
    triggered?(copy, event, 'DOT-Docs/modules/dot-design/attachments/tutorial/commands.sh')
end
live_steps = workflows.fetch('kubernetes-helm-runtime-e2e.yml').fetch('jobs').values.flat_map { |job| job.fetch('steps', []) }
raise 'tutorial live workflow gate missing' unless live_steps.any? { |step| step['run'] == 'task testing:tutorial:live' }
puts 'Tutorial excerpt and input edits trigger executable acceptance, including missing-filter negative controls.'

%w[wasm-runtime-e2e.yml vagrant-wasm-runtime-isolation.yml].each do |name|
  setup = workflows.fetch(name).fetch('jobs').values.flat_map { |job| job.fetch('steps', []) }
                   .select { |step| step.fetch('uses', '').start_with?('bytecodealliance/actions/wasmtime/setup@') }
  raise "missing Wasmtime setup: #{name}" if setup.empty?
  setup.each do |step|
    raise "Wasmtime setup must use runner-owned temporary storage: #{name}" unless
      step.fetch('env', {})['TMPDIR'] == '${{ runner.temp }}'
  end
end
puts 'Wasmtime installer temp paths are confined to the runner-owned temporary directory.'
