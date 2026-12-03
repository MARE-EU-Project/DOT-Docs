// Narrative documentation only. Java and the generated schemas own model
// shapes, required fields, constraints and enum values; examples come from the
// shared model-compatibility corpus rather than a second authored model.
export const notes = {
  Composition: {
    purpose: 'Describe one reusable use case by selecting DOTs as Vertices and connecting their logical interfaces.',
    guidance: 'A Composition requires at least two Vertices and an Edge carrying a Channel between distinct Vertices. Use standalone DOT commands for one tool. Vertex references must name declared members and explicit readiness dependencies must be acyclic; interface edges may form cycles. All Connectors declared by each selected DOT are available to Channels; Contracts are resolved from their authoritative DOT owners without separate composition lists. Host forwarding remains explicit through vertex/connector selections. Catalogue resolution, reviewed locks, credentials, deployment ownership and live acceptance remain separate executor concerns.',
    fields: {
      apiVersion: 'Identifies the portable composition input profile understood by the reader.',
      kind: 'Distinguishes a composition declaration from other document kinds.',
      id: 'Stable identity used to associate lifecycle ownership with this composition, independent of its display name.',
      name: 'Human-readable name for the use case, not a replacement for its ownership identity.',
      version: 'Version label for this use-case declaration; it is not the version of every participating tool.',
      vertices: 'At least two named graph Vertices selecting canonical DOT definitions and their deployments.',
      edges: 'At least one directed Edge between distinct Vertices. Channels select their logical interfaces.',
    },
  },
  Vertex: {
    purpose: 'Select one canonical DOT release for a named role in a composition.',
    guidance: 'Use the Vertex name in graph references and the DOT identity for catalogue resolution. A qualified source must agree with the selected DOT metadata. Choose a deployment ID rather than a manifest-type label; dependencies express readiness order, not interface compatibility or application data flow.',
    fields: {
      name: 'Composition-local name used by edges, dependencies and other Vertex references.',
      source: 'Location or qualified catalogue reference from which the canonical definition is resolved.',
      dotId: 'Exact identity expected in the resolved DOT definition.',
      dotVersion: 'Exact component version expected in that definition, checked independently of the source location.',
      deployment: 'ID of the deployment alternative to use from the selected DOT.',
      dependsOn: 'Other Vertex names whose readiness is a prerequisite for this Vertex.',
      deploymentInputs: 'Configuration, workload selection and explicit runtime grants for this deployment instance.',
    },
  },
  DeploymentInputs: {
    purpose: 'Supply deployment-instance choices without changing the reusable DOT definition.',
    guidance: 'Inputs target configuration declared by services of the selected deployment. They do not introduce another manifest or imply permission to use undeclared environment settings, workloads, host resources or hardware. Resolution and adapter support are checked by the executor.',
    fields: {
      environment: 'Service-scoped environment values or references to private values.',
      configFiles: 'Local configuration files bound to declared service file destinations.',
      volumes: 'Explicit host storage sources bound to declared logical volume requirements.',
      workloads: 'Mappings from logical service IDs to actual Compose or Kubernetes workloads.',
      ociRuntime: 'Explicit authorization for the declared Linux capability and host-namespace requirements.',
      cdiDevices: 'Concrete CDI device assignments for declared logical device requirements.',
    },
  },
  DeploymentEnvironment: {
    purpose: 'Provide one declared environment setting to a selected deployment service.',
    guidance: 'Choose either a literal value or a secret reference, never both. An empty literal remains a deliberate value. Sensitive settings use references rather than authored secrets; omitted service selection is usable only when the executor can resolve it unambiguously.',
    fields: {
      service: 'Logical deployment-service ID receiving this setting.',
      name: 'Environment-variable name declared by that service.',
      value: 'Literal configuration text for a non-sensitive setting.',
      secretRef: 'Reference to the private value supplied through an executor-supported secret store.',
    },
  },
  DeploymentConfigFile: {
    purpose: 'Bind a local configuration file to a service-declared file destination.',
    guidance: 'The source is deployment input, not another file the executor may inspect for deployment instructions. The target must match the selected service configuration; source existence, path resolution and unambiguous service selection are executor checks.',
    fields: {
      service: 'Logical deployment-service ID receiving the file.',
      source: 'Local input file to read, resolved in the composition input context.',
      target: 'File path declared by the service where this configuration is supplied.',
    },
  },
  DeploymentVolumeSource: {
    purpose: 'Bind an explicit host storage source to a declared service volume.',
    guidance: 'This records an operator grant, not a request to discover or create arbitrary host storage. The current executor requires a supported direct-container adapter and an absolute bind source; read-only intent comes from the declared volume requirement rather than an invented field here.',
    fields: {
      service: 'Logical deployment-service ID whose volume is being bound.',
      name: 'Logical volume name declared by that service, not the host path.',
      type: 'Storage-source mechanism interpreted by the supported runtime adapter.',
      source: 'Explicit host location supplied for the declared volume.',
    },
  },
  OciRuntimeGrant: {
    purpose: 'Authorize the Linux runtime privileges explicitly declared by a selected deployment.',
    guidance: 'A declaration of elevated requirements is not permission to grant them. The executor checks the exact grant against the DOT requirements and rejects unsupported adapters or mismatches; this is not an unrestricted privileged-container switch.',
    fields: {
      capabilities: 'Linux capabilities the operator explicitly permits for the selected workload.',
      hostNamespaces: 'Host namespaces whose inheritance the operator explicitly permits.',
    },
  },
  CdiDeviceBinding: {
    purpose: 'Assign an installed CDI device to a logical device requirement of a deployment.',
    guidance: 'Bind the declared requirement to a concrete device of the same CDI kind. This does not install a CDI specification, allocate hardware or authorize an arbitrary host device path; availability and supported adapter behavior remain deployment concerns.',
    fields: {
      requirement: 'Logical device-requirement name declared by the selected service configuration.',
      device: 'Fully qualified CDI device identity chosen by the operator.',
    },
  },
  ServiceWorkloadBinding: {
    purpose: 'Map a logical deployment service to the workload that actually materializes it.',
    guidance: 'Select one workload mechanism for the deployment in use. The outer service is a DOT service ID; the nested selector names runtime objects. This distinction is essential for multi-service manifests and prevents the executor from guessing or operating on an unrelated workload.',
    fields: {
      service: 'Logical service ID in the selected deployment.',
      compose: 'Selector for the Compose service implementing that logical service.',
      kubernetes: 'Selector for the Kubernetes workload and, where necessary, its container.',
    },
  },
  ComposeWorkloadBinding: {
    purpose: 'Select the Compose service implementing one logical DOT service.',
    guidance: 'Use the service key in the declared Compose manifest, not a generated container name or the logical DOT service ID by assumption. The executor verifies that the mapping is valid for the selected deployment.',
    fields: {
      service: 'Compose manifest service key selected for this logical service.',
    },
  },
  KubernetesWorkloadBinding: {
    purpose: 'Select the Kubernetes workload implementing one logical DOT service, including Helm-rendered workloads.',
    guidance: 'Labels must identify the intended workload unambiguously within the deployment scope. Select a container when needed rather than relying on order. This is not a grant to adopt unrelated resources or a replacement for lifecycle ownership checks.',
    fields: {
      matchLabels: 'Label key/value pairs used to select the workload.',
      container: 'Name of the container within the selected workload to which service configuration applies.',
    },
  },
  ServiceReference: {
    purpose: 'Identify a logical service on a composition member.',
    guidance: 'Service identities come from the selected deployment, not from runtime container or Pod names. Java checks graph membership; the executor additionally resolves the service against the chosen DOT deployment.',
    fields: {
      instance: 'Composition member containing the service.',
      service: 'Logical service ID within that member deployment.',
    },
  },
  ServicePortReference: {
    purpose: 'Select a declared service port used as a concrete edge endpoint.',
    guidance: 'The port field is a named service-port key, not a numeric port or URL. Endpoint selection may identify broker transport separately from the logical message producer; the executor checks the selected endpoint against the edge and deployment.',
    fields: {
      instance: 'Composition member supplying the endpoint service.',
      service: 'Logical deployment service supplying the endpoint.',
      port: 'Declared port name on that service.',
    },
  },
  Edge: {
    purpose: 'Connect two vertices in a specified direction.',
    guidance: 'Group the logical interface connections for this ordered pair in the channels list.',
    fields: {
      name: 'Composition-local name for the edge.',
      from: 'Name of the provider vertex.',
      to: 'Name of the consumer vertex.',
      channels: 'One or more interface connections between the endpoint vertices.',
    },
  },
  Channel: {
    purpose: 'Connect a provided Connector to a required Connector and declare how the consumer receives its connection details.',
    guidance: 'The arrow expresses logical provision, not necessarily packet direction. Parameter, endpoint, security and materializer choices must agree with the resolved interfaces. Use the singular or plural materializer form, not both. A compatible declaration or configured connection is not proof of network reachability or a successful live operation.',
    fields: {
      name: 'Composition-local name used to identify this connection and select its probe.',
      fromConnector: 'Connector ID declared by the provider vertex.',
      toConnector: 'Connector ID declared by the consumer vertex.',
      parameters: 'Named values used to bind parameters of the selected operation or channel.',
      endpoint: 'Explicit service-port endpoint when the edge needs one instead of the inferred binding.',
      network: 'Externally supplied gateway address for a cross-runtime connection.',
      materializer: 'Single consumer-configuration action for this edge.',
      materializers: 'Several consumer-configuration actions derived from this same edge.',
      security: 'Bindings connecting Contract security requirements to declared consumer credential inputs.',
      probe: 'Optional protocol-specific fixture for a supported active Contract check.',
    },
  },
  OperationParameterBinding: {
    purpose: 'Supply one named operation or channel parameter on a edge.',
    guidance: 'The containing map supplies the parameter name; this object supplies its value. The executor checks it against the selected Contract operation. Do not use operation parameters as a substitute for secret references or undeclared deployment configuration.',
    fields: {
      value: 'Text used to bind the named parameter while resolving the operation or channel.',
    },
  },
  NetworkBinding: {
    purpose: 'Declare an existing gateway through which a edge crosses runtime boundaries.',
    guidance: 'The operator supplies reachability; the executor does not provision the gateway, change host routing or turn a logical edge into connectivity. The declaration is separate from active reachability and Contract checks.',
    fields: {
      adapter: 'Cross-runtime connection strategy understood by the executor.',
      host: 'Gateway host reachable from the consuming runtime, without a URL scheme or path.',
      port: 'Gateway listener port corresponding to the selected endpoint.',
    },
  },
  Materializer: {
    purpose: 'Turn a resolved edge value or local input file into declared consumer configuration.',
    guidance: 'A file destination can copy a source file or inject a resolved value at a JSON Pointer; injection couples valueFrom with that pointer. An environment destination names a declared variable and has no source file. URI templates transform the selected value, not arbitrary runtime state. These actions configure a connection; they do not translate protocols.',
    fields: {
      type: 'Destination mechanism used to supply configuration to the consumer.',
      source: 'Local source file for a file-based materialization.',
      valueFrom: 'Which resolved endpoint, operation or channel value to use for injection.',
      uriTemplate: 'URI template applied to the selected value through its value variable.',
      target: 'Exact instance, service and declared configuration destination receiving the result.',
    },
  },
  MaterializerTarget: {
    purpose: 'Identify the declared consumer configuration location written by a materializer.',
    guidance: 'Select fields matching the materializer destination rather than mixing file and environment targets. File paths and variable names must already be declared by the target service. The JSON Pointer addresses content inside the source configuration, not a filesystem path or a schema field.',
    fields: {
      instance: 'Composition member receiving the materialized configuration.',
      service: 'Logical deployment service receiving the configuration.',
      path: 'Declared service file destination used for file materialization.',
      jsonPointer: 'Location in structured configuration where a resolved value is injected.',
      environmentVariable: 'Declared service environment-variable name receiving the resolved value.',
    },
  },
  MaterializerType: {
    purpose: 'Choose the consumer configuration destination for a materializer.',
    guidance: 'The choice determines which source and target fields make sense together. It does not select a deployment mechanism or grant permission to modify undeclared consumer settings. Use the exact schema spelling.',
    fields: {},
  },
  MaterializerValueFrom: {
    purpose: 'Choose which resolved connection value a materializer uses.',
    guidance: 'Endpoint, operation and channel values have different meanings; select the one expected by the consumer. This is not a general expression language, a secret lookup or a source of live runtime state. The schema owns the supported choices.',
    fields: {},
  },
  SecretReference: {
    purpose: 'Identify a private value without storing that value in the composition.',
    guidance: 'A reference is not the credential itself and does not imply that every store or adapter is supported. The executor applies store-specific lookup and native-reference rules; keep resolved values out of authored documents, locks and public evidence.',
    fields: {
      store: 'Secret-store mechanism used to interpret the reference.',
      name: 'Secret object or private input name within that store.',
      key: 'Entry within the named secret where the selected store needs one.',
      version: 'Store-specific secret revision selector, not a DOT or composition version.',
    },
  },
  EdgeSecurity: {
    purpose: 'Bind security requirements of the selected Contract operation to consumer inputs.',
    guidance: 'Bindings must satisfy a supported complete security requirement alternative, not merely name a familiar authentication technology. Resolution checks declarations; successful authentication, authorization and policy behavior require separate live evidence.',
    fields: {
      bindings: 'Security-scheme bindings participating in this edge authentication configuration.',
    },
  },
  SecurityBinding: {
    purpose: 'Explain how one required Contract security scheme is supplied by a consuming service.',
    guidance: 'The executor checks the scheme against the selected operation and the mechanism against its supported security profile. Credential parameters refer to declared configuration on the consuming instance, not a new identity provider or literal token. Declared scopes do not by themselves prove that access was granted.',
    fields: {
      scheme: 'Security-scheme name declared by the selected Contract operation.',
      mechanism: 'Executor-supported authentication mechanism used to satisfy that scheme.',
      participant: 'Consuming instance and logical service whose declared inputs supply the credentials.',
      parameters: 'Mechanism-specific parameter names mapped to declared service environment settings.',
      scopes: 'Requested scope names used when satisfying the Contract security requirement.',
    },
  },
  SecurityParameterBinding: {
    purpose: 'Connect one authentication parameter to a declared service environment setting.',
    guidance: 'The containing security binding determines what the parameter means. This object identifies where its value is configured; sensitive values must still be supplied through the proper private input path rather than embedded here.',
    fields: {
      environmentVariable: 'Declared variable on the participant service supplying this authentication parameter.',
    },
  },
  EdgeProbe: {
    purpose: 'Choose a protocol-specific active-check fixture for a edge.',
    guidance: 'Select one protocol fixture matching the resolved Contract standard. Portable fixture validity does not promise that an executor supports every deployment, operation or transport combination. Active checks may call APIs or publish messages and must be deliberately selected; they are not passive topology inspection.',
    fields: {
      openapi: 'Response-value expectation for a supported OpenAPI operation.',
      graphql: 'GraphQL operation, transport and any verification or cleanup operations.',
      grpc: 'Reflection-based RPC request and finite-response assertions.',
      asyncapi: 'Broker delivery fixture with message correlation and optional authentication.',
    },
  },
  JSONExpectation: {
    purpose: 'Assert that a selected part of a JSON result equals an expected value.',
    guidance: 'The pointer selects content, not a URL or query expression; an empty pointer selects the whole document. Explicit null is an expected value and must not be confused with an omitted equals field. Protocol-specific execution determines which result document is checked.',
    fields: {
      pointer: 'JSON Pointer locating the value to compare within the result document.',
      equals: 'Expected JSON value, including an explicit null when that is the intended assertion.',
    },
  },
  OpenAPIProbe: {
    purpose: 'Add a JSON response-value assertion to a supported OpenAPI edge probe.',
    guidance: 'The operation comes from the edge Connector and verified Contract, not a second handwritten URL or operation definition. When this assertion block is present, expect is required and the selected operation must be a safe GET or OPTIONS operation; HEAD cannot carry this JSON assertion. A successful HTTP status alone is different from a matched response expectation.',
    fields: {
      expect: 'Result-value assertion applied in addition to the native Contract response checks.',
    },
  },
  GraphQLProbe: {
    purpose: 'Describe a GraphQL query, mutation or subscription check against the selected interface.',
    guidance: 'The executable document must agree with the verified schema and Connector-selected operation. Queries use HTTP (the default), may declare expect, and cannot declare verify, trigger or cleanup. Mutations require HTTP, expect, a verify query and a cleanup mutation; trigger is forbidden. Subscriptions require explicit SSE transport, expect, a trigger mutation and a cleanup mutation; verify is forbidden. These are bounded acceptance fixtures, not a general GraphQL client or a guarantee of application rollback.',
    fields: {
      path: 'Absolute HTTP endpoint path on the resolved service, starting with a slash; not a full URL.',
      document: 'Executable GraphQL document used for the main check.',
      operationName: 'Operation name selecting the intended operation within that document.',
      variables: 'Named GraphQL input values for the main operation.',
      transport: 'HTTP is the default for queries and mutations; subscriptions must explicitly select SSE.',
      expect: 'JSON result assertion; optional for a query and required for a mutation or subscription.',
      verify: 'Follow-up query used to verify the effect of a mutation.',
      trigger: 'Mutation used to produce an event for a subscription check.',
      cleanup: 'Mutation intended to remove the test effect after the supported probe sequence.',
    },
  },
  GraphQLOperation: {
    purpose: 'Supply a supporting GraphQL operation within a probe sequence.',
    guidance: 'Use this for the verification, trigger or cleanup role selected by GraphQLProbe. The executor checks the document against the same verified schema and the operation kind required for that role; an operation name is not a substitute for the document.',
    fields: {
      document: 'Executable GraphQL document for the supporting operation.',
      operationName: 'Name selecting the intended operation within that document.',
      variables: 'Named GraphQL inputs for this supporting operation, separate from the main probe inputs.',
    },
  },
  GraphQLTransport: {
    purpose: 'Choose how the GraphQL probe operation is delivered.',
    guidance: 'Transport and operation kind are separate choices and must form an executor-supported combination. Selecting a streaming transport does not make a query a subscription or grant support for arbitrary GraphQL protocols. Use the exact schema spelling.',
    fields: {},
  },
  GRPCProbe: {
    purpose: 'Describe a reflection-based RPC check with a finite request and response sequence.',
    guidance: 'Choose the single-request or request-sequence form, not both, to match the selected RPC shape. The current profile requires server reflection and the selected Contract method must declare MethodOptions.idempotency_level = NO_SIDE_EFFECTS. Reflection alone does not satisfy that safety requirement. Every streaming RPC needs an explicit positive responseCount; unary probes default to one response. Finite stream completion, response count and content assertions are separate checks; declaring a fixture is not proof that a server implements the RPC.',
    fields: {
      plaintext: 'Whether the probe uses an unencrypted connection instead of its TLS transport.',
      serverReflection: 'Declaration that server reflection is used to obtain the executable RPC description.',
      request: 'Single JSON request message for an RPC with a non-streaming request side.',
      requests: 'Ordered JSON messages supplied to a client-streaming request side.',
      responseCount: 'Expected number of responses after the finite RPC completes; explicitly positive for every streaming RPC.',
      responseMatch: 'Which received responses must satisfy the content expectation.',
      expect: 'JSON value assertion evaluated against the selected response messages.',
    },
  },
  GRPCResponseMatch: {
    purpose: 'Choose which responses in a finite RPC result must match an expectation.',
    guidance: 'Response selection does not replace the expected response count or the RPC completion check. Choose a policy appropriate to the operation instead of treating one matching streaming message as proof of the entire exchange. The schema owns the policy names.',
    fields: {},
  },
  AsyncAPIProbe: {
    purpose: 'Describe an active broker delivery check tied to the selected AsyncAPI operation and message.',
    guidance: 'The executor verifies the message against the Contract and injects fresh correlation at the selected pointer before testing delivery. Match the transport to the resolved broker bindings; stale or unrelated messages are not successful acceptance. This does not establish broker durability, production authorization or end-to-end business processing.',
    fields: {
      protocol: 'Broker transport used to execute this delivery fixture.',
      message: 'JSON message template whose application content is checked against the selected Contract message.',
      correlationPointer: 'Location within the message where the fresh probe correlation value is inserted and later checked.',
      qos: 'MQTT request quality accepts 0, 1 or 2 at resolution; omit or use zero for other transports. Actual delivery still needs a live probe.',
      authentication: 'Broker login configuration for a supported authenticated probe.',
    },
  },
  AsyncAPIProbeAuthentication: {
    purpose: 'Provide broker login identity and a reference to its private password for an active delivery check.',
    guidance: 'The current AMQP 0-9-1 probe requires this authentication object, with a username and passwordSecretRef. Current MQTT, NATS and Kafka probes reject this object; their supported probe profiles are unauthenticated. This is a dotx probe limitation, not a claim that those brokers lack authentication. The password stays in an executor-supported secret source rather than in the fixture, and this object does not configure the broker itself.',
    fields: {
      username: 'Login identity presented by the probe client.',
      passwordSecretRef: 'Reference used to obtain the private broker password at execution time.',
    },
  },
  AsyncAPIProtocol: {
    purpose: 'Select the broker transport used by an AsyncAPI active probe.',
    guidance: 'This choice is separate from message ownership and must agree with the resolved transport binding and supported adapter. It does not declare that every feature of that broker protocol is implemented. Use the exact values emitted by the schema.',
    fields: {},
  },
};
