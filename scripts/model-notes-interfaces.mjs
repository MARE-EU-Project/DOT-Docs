// Narrative documentation only. Java models and their generated schemas remain
// authoritative for fields, wire types, constraints and enum values.
export const notes = {
  Dot: {
    purpose: 'Describe one reusable software product or component: its identity, capabilities, interfaces and supported deployment alternatives. A DOT definition is not a running instance or a complete multi-tool use case.',
    guidance: 'Keep one canonical product definition for the selected tool release. A composition selects instances and deployments, connects Connectors and supplies use-case inputs; do not copy product definitions for each scenario. The CLI deploys from the selected dot.json, not from nearby Dockerfiles or manifests. Java validation checks the aggregate and its declared relationships; catalogue resolution, verified Contract downloads and live acceptance are separate checks.',
    fields: {
      id: 'Stable, case-sensitive component identity. A release-qualified identity must agree exactly with name and version. Legacy textual and UUID-shaped keys remain readable, but are not automatic aliases for a different catalogue entry.',
      name: 'Readable product or component name, kept separate from the bundle directory and runtime-instance name. For a qualified identity, changing this name also changes the identity relationship that must be reviewed.',
      version: 'Release of the represented software, not a revision counter for catalogue edits. Image packaging tags, Helm chart versions and Contract-language versions are separate. Label unreleased planning, source-adapted and test components honestly.',
      description: 'Optional human explanation of purpose, intended use and important limitations. It does not replace machine-readable Contracts, deployment inputs or acceptance evidence.',
      groups: 'Open classification labels rather than a closed domain enum. Ownership labels such as internal and external are interpreted by workflows; they do not grant permissions or establish production maturity.',
      metadata: 'Audit timestamps for this definition. Java construction provides initial values, but raw JSON still needs the required timestamp properties; metadata is not live deployment state.',
      skills: 'Capability references serialized as ID-only objects. Choose at least one meaningful catalogue capability; its label and description belong to the Skill catalogue rather than being repeated in every DOT.',
      contracts: 'Authoritative interface declarations owned by this exact DOT release. Published catalogue roots need complete URL-backed declarations. References to dependency interfaces belong on Connectors with an explicit origin, not as copied declarations here.',
      connectors: 'Embedded logical integration points provided or required by the component. Their IDs are local to this DOT and are the keys used by service bindings and composition edges; addresses and credentials do not belong here.',
      runtimes: 'Alternative ways the component can run on its supported platforms. A deployment instance chooses one named deployment; declaring several alternatives does not request that all of them be launched.'
    }
  },
  Skill: {
    purpose: 'Name a reusable, high-level capability so that components can be classified and discovered by what they do. A Skill is not executable code, an API operation or a deployment recipe.',
    guidance: 'A standalone Skill has its own descriptive metadata, while Dot.skills serializes only its identity. The catalogue resolves that identity to the authoritative label, description and capability category. Domain reference validation checks the key; repository validation checks that the referenced capability exists and is not merely a category asset.',
    fields: {
      id: 'Stable, case-sensitive capability key. Moving a catalogue file or changing a display label must not silently create a different identity; unknown keys are not interpreted as names.',
      name: 'Human-readable capability label for a complete Skill entity. It is omitted from the ID-only reference view inside a DOT.',
      description: 'Optional explanation of the capability and its scope. Describe the ability without duplicating the interface Contract or claiming that a runtime has been verified.'
    }
  },
  Metadata: {
    purpose: 'Record when a domain definition was created and last updated. These are audit values for the authored record, not workload start times or health observations.',
    guidance: 'Java constructors and builders initialize timestamps, but authors of raw JSON must supply the properties required by the generated schema. Callers manage subsequent updates; changing another field does not automatically refresh updated. The model does not enforce chronological ordering between these two timestamps or turn them into a version history.',
    fields: {
      created: 'Instant at which this definition record was created, serialized as an offset-bearing date-time. Keep it distinct from the release date of the represented software and from a deployment creation time.',
      updated: 'Instant recorded for the latest authored change. Update it deliberately when appropriate; it is not an automatically maintained clock, a lock digest or proof that a live instance matches the definition.'
    }
  },
  Version: {
    purpose: 'Carry a semantic software version or the special latest selector as a single JSON string. Use it where the owning model needs a software or platform version rather than a free-form label.',
    guidance: 'The Java default is 0.0.0; it is not evidence of a released component. Concrete values follow SemVer precedence, including prereleases; build metadata is ignored for precedence comparisons. The latest selector sorts after concrete versions and delegates selection to its context, so it is not an immutable artifact pin. Contract.version is a separate document-language string, not this value object. There is no nested JSON value property.'
  },
  Contract: {
    purpose: 'Identify one authoritative interface specification and the exact downloadable document that describes it. Connectors select interactions from that document instead of copying its protocol and payload details.',
    guidance: 'Keep the declaration at its owning DOT and retain that identity when another component consumes or implements the interface. Qualified identities must agree with the exact owning DOT release, standard and local Contract name. Complete definitions carry a verified URL/hash payload; an ID-only reference view is not a publishable owned declaration. Domain validation checks declaration relationships and metadata, while the CLI fetches, hashes and parses the document and resolves operations. Neither establishes that a producer implements the interface at runtime.',
    fields: {
      id: 'Stable interface identity, independent of its download URL. Catalogue identities include the originating DOT release and the exact standard/name suffix. Consumers retain this key rather than minting a consumer-owned copy.',
      name: 'Local, case-sensitive interface name within the owning DOT. It is part of the qualified identity, not a hostname, an operation selector or the upstream API release number.',
      version: 'Version of the document language declared by the verified payload: the OpenAPI or AsyncAPI marker, the native Protobuf syntax/edition, or 1.1 from the SPARQL Service Description query capability. Do not copy a tool release or info.version. GraphQL SDL has no such marker and omits this property.',
      standard: 'Interface language used to interpret the document and Connector selectors. Use the exact generated wire spelling; the Java enum constant name is not necessarily the serialized value.',
      format: 'Encoding of the downloaded document, not its transport protocol. It must be supported by the chosen standard; an extension or a matching file name does not establish compatibility.',
      payload: 'Structured raw-document location and integrity pin. The specification bytes are downloaded separately; this property does not embed the document or provide a local Contract-folder fallback.'
    }
  },
  Payload: {
    purpose: 'Locate an exact raw document and pin its bytes. This shared value describes a downloadable file, never the address of a deployed API or an instruction to execute it.',
    guidance: 'Contract.payload, DockerCompose.payload, KubernetesManifest.payload, Vagrantfile.payload, HelmValues.payload and EnvFile.payload use this same value; ConfigFile.payload optionally uses it too. There is no inline-text, Base64 or adjacent-file fallback. URLs must be absolute HTTPS without embedded credentials or fragments. The current-source CLI reuses bounded verification and a digest-addressed cache outside DOT bundles, rehashes cached bytes and fails on corruption. Offline use needs every required document already cached; it does not prove that an origin is currently available. Java/schema validity alone does not download bytes. A matching hash establishes byte identity, not publisher authority, license permission, safe execution, producer conformance or live availability.',
    fields: {
      url: 'Download location for the raw document, not an HTML viewer, deployed endpoint, local path or operation fragment. The owner determines whether the verified bytes are a Contract, manifest, values, dotenv or default configuration document.',
      sha256: 'Lower-case SHA-256 of the exact downloaded bytes. Formatting or newline changes alter this pin even if a reader considers the document equivalent; review changed bytes rather than silently replacing the expected digest.'
    }
  },
  ContractStandard: {
    purpose: 'Choose the interface-description language used by a Contract. This choice determines how the document is parsed, which encoding is valid and how a Connector operation is selected.',
    guidance: 'Use the exact serialized values shown by the generated enum reference; alternative capitalization, whitespace and Java constant names are not aliases. Standard version and document format remain separate properties. Selecting a supported language is not a claim that every optional feature or live protocol behavior is implemented by the current CLI.'
  },
  DataFormat: {
    purpose: 'Identify the serialization format of a document or manifest payload. It describes how bytes are represented, not the purpose of the interface or the infrastructure that runs it.',
    guidance: 'The owning field determines which formats are valid. Contract formats must match their Contract standard, and Docker Compose, Kubernetes manifests and Helm values accept only their supported structured text encodings. A format enum does not add a new deployment mechanism, turn a Vagrantfile into YAML or describe an HTTP media type.'
  },
  Connector: {
    purpose: 'Give one provided or required interaction a stable, DOT-local integration key. Compositions connect these logical points; deployment service bindings connect locally provided, non-brokered interfaces to named ports.',
    guidance: 'Choose exactly one communication mode: a Contract operation, a supported provider-neutral requirement, or explicit contractless communication facts. Do not duplicate direction, protocols or media types for a Contract-backed Connector. Aggregate validation checks references, selector syntax and deployment bindings; the CLI resolves actual Contract operations. Declarations and a compatible wire are not live reachability, authentication or production acceptance.',
    fields: {
      id: 'Stable key used by composition endpoints and deployment Connector bindings. Prefer meaningful DOT-local kebab-case names. Legacy UUID strings remain readable, but display names and selectors are not aliases for this key.',
      name: 'Readable label for the interaction. It can help an author choose a Connector, but edges and service bindings reference id rather than this display label.',
      role: 'Whether this component offers the interaction or depends on it. This logical provider/consumer relationship is independent of which participant initiates a network request or the direction of payload flow.',
      contractId: 'Exact authoritative Contract identity, required together with selector. Local IDs resolve only against this DOT’s declarations. External IDs must be owner-qualified; dotx derives the exact originating DOT from the prefix and resolves it in the selected catalogue without searching other owners or releases.',
      selector: 'Standard-specific operation within contractId. Communication facts come from that verified operation; do not duplicate them on the Connector. Omit both fields in requirement-based and contractless modes.',
      requirement: 'Provider-neutral, versioned requirement on a REQUIRES Connector. A composition chooses and verifies the concrete provider. It cannot be combined with a Contract reference or explicit contractless communication facts.',
      direction: 'Payload-flow direction relative to the declaring DOT, only for a contractless Connector. Do not infer it solely from PROVIDES or REQUIRES; request/response interactions and transport initiation are different concepts.',
      protocols: 'Explicit communication protocols for a contractless interaction. Declare the actual supported boundary rather than treating a display label, file format or service name as a protocol.',
      mediaTypes: 'Explicit payload media types for a contractless interaction. These describe the exchanged representation, not a full payload schema or a guarantee that another component understands its domain meaning.'
    }
  },
  ConnectorDirection: {
    purpose: 'Describe the direction of data flow at a contractless interaction relative to the declaring DOT. It fills in a communication fact that cannot be derived from an authoritative Contract.',
    guidance: 'Ingress means flow into the DOT, egress means flow out, and bidirectional means both. Keep this separate from the Connector provider/consumer role and from the direction of a TCP connection. The current contractless matcher requires complementary directions alongside compatible protocols and media types; the enum alone proves none of those other conditions.'
  },
  ConnectorRequirement: {
    purpose: 'State a narrow, versioned provider-neutral interface requirement instead of hard-coding a particular producer Contract. The current supported profile concerns OIDC discovery.',
    guidance: 'Use it only on a REQUIRES Connector and do not combine it with Contract or explicit contractless fields. A composition edge selects the real provider and the CLI checks the supported requirement profile against its verified Contract. This is not an arbitrary semantic label, automatic provider discovery or full OIDC, TLS and production IAM acceptance.'
  },
  ConnectorRole: {
    purpose: 'Distinguish a component that provides an interaction from one that requires it. This is the logical relationship used to connect a provider Connector to a consumer Connector.',
    guidance: 'Role is not payload-flow direction, server/client process type or permission to call an API. A component can provide an HTTP operation even when another component initiates the request. Complementary roles do not replace Contract identity, operation, protocol, security or live acceptance checks.'
  }
};
