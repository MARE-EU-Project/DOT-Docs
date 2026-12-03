// Documentation prose only. Java and generated schemas define the model shapes.
export const notes = {
  Runtime: {
    purpose: 'Groups the deployment alternatives for one infrastructure platform inside a DOT.',
    guidance: 'Choose a deployment from this group rather than treating every entry as a workload to start. Deployment IDs must be distinct within the runtime, and every manifest must target the runtime platform. This declaration is not a running instance or a readiness report.',
    fields: {
      platform: 'The infrastructure on which these deployment alternatives can run.',
      deployments: 'Named ways to deploy this DOT on the selected platform.',
    },
  },
  Platform: {
    purpose: 'Identifies the infrastructure targeted by a runtime, independently of its deployment mechanism.',
    guidance: 'Keep the platform version separate from the software release and chart version. Java construction defaults the engine to Kubernetes and the platform version to latest; those defaults do not waive required raw JSON properties. A platform declaration does not install the infrastructure or prove that its tools are available; the deployment environment resolves version selectors and checks readiness.',
    fields: {
      engine: 'The infrastructure engine that hosts the workload.',
      version: 'The platform or runtime version selector, not the deployed product version.',
    },
  },
  PlatformEngine: {
    purpose: 'Names where a workload runs.',
    guidance: 'Use this infrastructure vocabulary on Platform. It is different from the manifest mechanism: multiple deployment mechanisms can target the same engine. An engine value does not promise that the current executor supports every operation on that platform.',
    fields: {},
  },
  Deployment: {
    purpose: 'Describes one selectable deployment mechanism and the logical services it materializes.',
    guidance: 'The selected manifest, including its explicit pinned Payload references, is the complete deployment input; files beside dot.json are not an implicit fallback. Keep service IDs distinct within the deployment and select the deployment explicitly. Configuration belongs to each service, while instance names, live state and lifecycle ownership belong to the executor.',
    fields: {
      id: 'The stable name used to select this deployment alternative.',
      manifest: 'The platform-specific specification used to create the workload.',
      services: 'The logical services supplied by this particular deployment.',
    },
  },
  Manifest: {
    purpose: 'Provides the common base for concrete deployment specifications.',
    guidance: 'The existing type property selects the concrete manifest shape; it is not a second infrastructure selector. Supply the fields of that concrete manifest. Domain validation does not execute a payload, fetch a chart or establish deployment success.',
    fields: {
      type: 'The discriminator identifying how this manifest is deployed.',
    },
  },
  ManifestType: {
    purpose: 'Names how a workload is deployed and links that mechanism to its target platform.',
    guidance: 'Do not substitute this value for Platform.engine. The manifest subtype and its type must agree, and its target platform must match the enclosing runtime. Executor capabilities and installed tools remain separate from this model vocabulary.',
    fields: {},
  },
  Service: {
    purpose: 'Describes a logical service provided by one deployment, including its interfaces and configuration surface.',
    guidance: 'Use stable service IDs for composition inputs and named ports for Connector bindings. Contract entries are identity references, not copied declarations; their origin must resolve through the DOT interfaces. A logical service is not a native workload selector, and its host is not a promised public endpoint.',
    fields: {
      id: 'The stable service identifier within its deployment.',
      name: 'The readable name of the service.',
      host: 'The host by which the service is reached inside the deployment.',
      ports: 'Named service ports that can be selected by Connector bindings.',
      contracts: 'ID-only references to the interfaces exposed or consumed by this service.',
      connectorBindings: 'Mappings from this DOT\'s logical Connectors to the service\'s named ports.',
      config: 'The environment, files, storage and execution requirements supported by this service.',
    },
  },
  ConnectorBinding: {
    purpose: 'Maps a logical DOT Connector to a named port of one deployment service.',
    guidance: 'Use an exact Connector ID from the same DOT and an existing port name on the containing service. The binding connects logical interface selection to deployment structure; it does not contain a URL, credentials or a host-port publication rule.',
    fields: {
      connectorId: 'The exact DOT-local Connector identifier being materialized.',
      port: 'The name of the containing service port, not its numeric port value.',
    },
  },
  ServicePort: {
    purpose: 'Names a service endpoint port so interfaces can bind to it without copying runtime addresses.',
    guidance: 'Port names must be distinct within the service and must match ConnectorBinding.port exactly. A protocol label describes the endpoint; it does not itself supply an API Contract or authorize a probe. Host forwarding and externally reachable addresses are deployment-instance concerns.',
    fields: {
      name: 'The logical port name used by bindings and references.',
      protocol: 'The application or transport protocol label for this endpoint.',
      port: 'The numeric port exposed by the service inside its deployment.',
    },
  },
  Configuration: {
    purpose: 'Declares the configuration options and execution requirements supported by one service.',
    guidance: 'This is not a bag of applied operator values. Keep environment names, configuration paths, volume names and paths, and CDI requirement names unambiguous within the service; separate services can reuse those keys. Instance inputs supply overrides, storage bindings and secrets. Requirements never grant privileges by themselves.',
    fields: {
      environment: 'Environment options understood by the service.',
      configFiles: 'Configuration files the service can consume, with optional pinned non-sensitive default documents.',
      volumes: 'Logical mount points expected by the service.',
      cdiDevices: 'Logical requirements for devices supplied through CDI.',
      ociRuntime: 'Additional container capabilities or host-namespace requirements needing explicit authorization.',
    },
  },
  EnvironmentVariable: {
    purpose: 'Documents an environment option accepted by a service.',
    guidance: 'The declaration explains the option; deployment inputs provide the applied value. A reusable default can be used when there is no override, but a sensitive option must not embed a default. Marking a value sensitive is not encryption or a substitute for secret provisioning.',
    fields: {
      name: 'The environment variable name consumed by the workload.',
      description: 'An explanation of what the option controls.',
      defaultValue: 'Reusable non-sensitive text available when no instance override is supplied.',
      required: 'Whether the deployer must supply a value when the declaration provides none.',
      sensitive: 'Whether tooling must treat values for this option as sensitive.',
    },
  },
  ConfigFile: {
    purpose: 'Documents a configuration file expected by a service.',
    guidance: 'The path is the destination inside the workload, not a source file on the operator\'s machine. An optional payload is a shared Payload reference, never inline text or Base64; omit it when no default exists. Java null serializes as omission and does not expand raw-schema null acceptance. Instance inputs can supply replacement content. A sensitive file forbids every non-null default Payload, including an empty value or a publicly hosted document; a URL is not a secret-provisioning mechanism. This declaration alone creates no mount and does not verify remote bytes.',
    fields: {
      path: 'The destination path where the workload expects the configuration file.',
      description: 'An explanation of the file\'s role.',
      contentType: 'The media type describing how the file content should be interpreted.',
      payload: 'Optional HTTPS URL and SHA-256 pin of the default file used when no instance replacement is supplied. It must be absent for a sensitive file.',
      required: 'Whether content must be supplied when the declaration provides none.',
      sensitive: 'Whether tooling must protect the file content as sensitive information.',
    },
  },
  VolumeMount: {
    purpose: 'Declares a logical storage mount expected by a service.',
    guidance: 'Keep the logical name and workload destination separate from a host bind path, named volume or persistent-volume claim. The instance supplies the concrete source and authorization. A declared read-only expectation must be enforceable by the selected adapter; it is not a storage allocation or a cleanup policy.',
    fields: {
      name: 'The logical identifier used to bind storage to this mount.',
      path: 'The destination path inside the workload.',
      description: 'An explanation of the expected contents or use of the mount.',
      required: 'Whether the deployer must provide a concrete storage source.',
      readOnly: 'Whether the workload expects read-only access to this mount.',
    },
  },
  CdiDeviceRequirement: {
    purpose: 'Declares a service\'s need for a device exposed through the Container Device Interface.',
    guidance: 'The DOT names a logical requirement and device kind, not a host device path or a concrete allocated device. Deployment inputs bind a fully qualified device of the matching kind. Device allocation, CDI specification installation and authorization remain operator or orchestrator responsibilities.',
    fields: {
      name: 'The service-local logical identifier used when binding a concrete device.',
      kind: 'The CDI vendor/class identity that a supplied device must match.',
      description: 'An explanation of why the service needs this device.',
    },
  },
  OciRuntimeRequirements: {
    purpose: 'Declares additional Linux-container execution requirements using OCI vocabulary.',
    guidance: 'These are requests, not grants or unrestricted privileged mode. Compositions must explicitly authorize the declared set, and an adapter must fail closed when it cannot materialize the request. Duplicate declarations are rejected rather than silently removed during collection conversion.',
    fields: {
      capabilities: 'Additional Linux process capabilities needed by the workload.',
      hostNamespaces: 'Namespace types that the workload needs to share with the host instead of isolating.',
    },
  },
  OciLinuxNamespace: {
    purpose: 'Identifies a Linux namespace type in OCI execution requirements.',
    guidance: 'In hostNamespaces, this value requests sharing that namespace with the host, not creating a new isolated namespace. The serialized spelling follows OCI vocabulary. A model value is not permission to grant access, nor a guarantee of support by every adapter.',
    fields: {},
  },
  DockerImage: {
    purpose: 'Runs a pre-built container image as a Docker deployment alternative.',
    guidance: 'Reference a published image rather than expecting the CLI to build a nearby Dockerfile. Ordered environment-file payloads provide reusable defaults; later files and explicit instance environment values take precedence. Expose user-facing configuration through each logical service rather than adding deployment-level overrides to the model.',
    fields: {
      type: 'The discriminator selecting the Docker image manifest.',
      image: 'The compact image reference to pull and run. Raw schema/CLI input accepts digest pins; Java DockerImageTag decoding currently rejects them. Preserve the pin and use the raw/CLI route; Java parity remains open product/model work.',
      arguments: 'Ordered literal container arguments after the image reference. An omitted or empty list preserves the image command. Use public startup flags here and keep secrets in service configuration inputs.',
      envFiles: 'Ordered Docker-compatible environment-file payloads for reusable manifest defaults.',
    },
  },
  DockerImageTag: {
    purpose: 'Represents a container image tag as a compact JSON string.',
    guidance: 'Although Java exposes registry, image and version components, JSON uses one image-reference string, not an object containing those fields. The Java parser is tag-based and rejects digest references, including digest-pinned DockerImage.image values accepted by raw schema/CLI input and used by the tutorial. No supported digest-preserving Java aggregate decoding route is established. Preserve the digest and use raw/CLI validation and execution; Java decoding parity requires a reviewed model change and regenerated/compatibility-qualified artifacts. Image-reference parsing alone does not verify registry availability, artifact integrity or executor support.',
    fields: {},
  },
  DockerCompose: {
    purpose: 'References the exact Docker Compose document for a multi-container deployment.',
    guidance: 'The shared Payload identifies complete document bytes by HTTPS URL and SHA-256, not inline text, Base64 or a compose file beside dot.json. The format describes the downloaded document. Ordered environment-file references follow Compose precedence; instance overrides remain separate. Logical services and any native workload selection must agree with the selected deployment. Verification and cache readiness do not establish live deployment success.',
    fields: {
      type: 'The discriminator selecting the Docker Compose manifest.',
      format: 'The downloaded Compose document must use YAML or JSON; other DataFormat values fail owner validation.',
      payload: 'The shared Payload reference for the complete Compose document.',
      envFiles: 'Ordered environment-file payloads applied to the Compose invocation.',
    },
  },
  EnvFile: {
    purpose: 'References a reusable Docker-compatible environment document through a pinned Payload.',
    guidance: 'The URL must identify line-oriented dotenv bytes, not an adjacent file, inline string or Base64 content. The containing manifest determines ordering and override precedence. Keep deployment-instance values and credentials out of reusable documents; EnvFile is not a secret reference. Its compatibility-corpus example is shape-only: the current catalogue declares no EnvFile deployment.',
    fields: {
      payload: 'The shared Payload reference whose verified dotenv bytes are passed to Docker or Compose.',
    },
  },
  KubernetesManifest: {
    purpose: 'References the exact Kubernetes resource document used by a deployment.',
    guidance: 'The shared Payload identifies the complete YAML or JSON bytes by HTTPS URL and SHA-256; there is no inline, Base64 or adjacent-manifest fallback. Native resource syntax, tool readiness and live rollout are executor concerns beyond the domain\'s format checks. Do not confuse a logical service with the exact workload that an instance must select.',
    fields: {
      type: 'The discriminator selecting the Kubernetes manifest deployment.',
      format: 'The downloaded Kubernetes documents must use YAML or JSON; other DataFormat values fail owner validation.',
      payload: 'The shared Payload reference whose verified resource documents are applied by the adapter.',
    },
  },
  HelmChart: {
    purpose: 'References a Helm chart and preserves its reusable chart-level values.',
    guidance: 'Keep chart version separate from the represented tool release. The portable model permits an omitted repository, but the current dotx executor needs repository plus chart name, a complete OCI chart reference, or an explicit --registry / DOTX_REGISTRY input. It does not resolve pre-registered Helm aliases from the operator environment. Values are ordered, with later entries overriding earlier ones. Release name and namespace are instance concerns, while service-facing configuration belongs on Service.config.',
    fields: {
      type: 'The discriminator selecting a Helm chart deployment.',
      repository: 'The chart repository URL when the chart reference needs one.',
      chart: 'The chart name or self-contained chart reference.',
      version: 'The chart version selector, not the application\'s software version.',
      values: 'Ordered Helm values documents merged for chart rendering and installation.',
    },
  },
  HelmValues: {
    purpose: 'References one pinned values document for a Helm chart\'s template configuration.',
    guidance: 'Use this for chart-level settings such as resource configuration or persistence, rather than inventing extra portable model fields. Its shared Payload is an HTTPS URL and SHA-256 pin, not embedded YAML/JSON or Base64. The downloaded document format must be supported by Helm values validation. The containing chart controls merge order; supported environment, file and mount options still belong in service configuration.',
    fields: {
      format: 'The downloaded Helm values document must use YAML or JSON; other DataFormat values fail owner validation.',
      payload: 'The shared Payload reference whose verified bytes form one values-file input.',
    },
  },
  Vagrantfile: {
    purpose: 'References the complete Vagrantfile used to provision a virtual-machine deployment.',
    guidance: 'The shared Payload pins downloaded Ruby DSL bytes; it is not embedded code, Base64, a separately structured box declaration or an adjacent-file lookup. Review provisioning, mounts and networking before execution. Service configuration and instance overrides remain separate; verifying the document does not run or certify the virtual machine.',
    fields: {
      type: 'The discriminator selecting the Vagrant deployment.',
      payload: 'The shared Payload reference whose verified program bytes are supplied to Vagrant.',
    },
  },
  WebAssemblyModule: {
    purpose: 'References exact WebAssembly bytes and the WASI execution world used to run them.',
    guidance: 'Keep the module location and checksum together so the adapter can verify bytes before execution. The standard adapter supports local/file and HTTPS locations, and command arguments apply only to CLI execution. Service-declared configuration, explicit directory preopens and adapter support determine available resources; choosing a world does not grant arbitrary host access.',
    fields: {
      type: 'The discriminator selecting the WebAssembly deployment.',
      module: 'The location from which the adapter obtains the module or component.',
      execution: 'The WASI world used to invoke the artifact.',
      arguments: 'Arguments passed to the CLI command after the module path.',
      sha256: 'The lower-case SHA-256 pin of the exact artifact bytes.',
    },
  },
  WebAssemblyExecution: {
    purpose: 'Selects the WASI execution world expected by a WebAssembly artifact.',
    guidance: 'Match the artifact\'s implemented world to the intended command or HTTP service behavior. Command arguments and HTTP service ports have different executor rules. This selector is not a generic promise to run every WebAssembly component or provide unrestricted operating-system access.',
    fields: {},
  },
};
