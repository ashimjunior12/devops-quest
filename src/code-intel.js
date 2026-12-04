/* ===================== Code editor: IntelliSense knowledge =====================
   Small schemas for the files DevOps people write every day, with a plain-English doc for every key.
   Schema node: { d: doc, v: [values], o: {children} (object), a: node (array of these), m: node (map of
   name -> node), s: "string"|"number"|"bool" }. Keys of `o` ending in "?" are optional-looking but treated
   the same. */
{
const CI = window.CodeIntel = {};
const o = (d, kids, x = {}) => ({ d, o: kids, ...x });
const arr = (d, item, x = {}) => ({ d, a: item, ...x });
const val = (d, v, x = {}) => ({ d, ...(v ? { v } : {}), ...x });
const map = (d, item, x = {}) => ({ d, m: item || val("A value."), ...x });

/* ---------- Kubernetes ---------- */
const probe = d => o(d, {
  httpGet: o("Probe with an HTTP GET; 200-399 counts as success.", { path: val("URL path to request, e.g. /health."), port: val("Container port (number or name)."), scheme: val("HTTP or HTTPS.", ["HTTP", "HTTPS"]) }),
  tcpSocket: o("Probe by opening a TCP connection.", { port: val("Port to connect to.") }),
  exec: o("Probe by running a command in the container; exit 0 = success.", { command: arr("Command and arguments.", val("An argument.")) }),
  initialDelaySeconds: val("Seconds to wait after the container starts before the first probe.", null, { s: "number" }),
  periodSeconds: val("How often to probe (default 10).", null, { s: "number" }),
  timeoutSeconds: val("Seconds before a probe times out (default 1).", null, { s: "number" }),
  failureThreshold: val("Consecutive failures before giving up (default 3).", null, { s: "number" }),
  successThreshold: val("Consecutive successes to be considered healthy again.", null, { s: "number" })
});
const resources = o("CPU and memory this container asks for (requests) and may use at most (limits).", {
  requests: o("Reserved for the container; the scheduler only places the pod where these fit.", { cpu: val("CPU cores: 1, 0.5 or 500m (millicores)."), memory: val("Memory: 128Mi, 1Gi (Mi/Gi are powers of two).") }),
  limits: o("The ceiling: CPU above it is throttled, memory above it is OOMKilled.", { cpu: val("Max CPU, e.g. 1 or 500m."), memory: val("Max memory, e.g. 256Mi.") })
});
const container = o("A container in the pod.", {
  name: val("Container name (unique in the pod)."),
  image: val("Image to run, ideally with an exact tag: repo/name:1.4.2.", ["catshop:1.1", "nginx:1.27-alpine", "redis:7-alpine", "postgres:16-alpine", "busybox:1.36"]),
  imagePullPolicy: val("When to pull the image.", ["IfNotPresent", "Always", "Never"]),
  command: arr("Overrides the image's ENTRYPOINT.", val("An argument.")),
  args: arr("Overrides the image's CMD (arguments).", val("An argument.")),
  workingDir: val("Working directory inside the container."),
  ports: arr("Ports the container listens on (documentation + named ports).", o("A container port.", { containerPort: val("Port number the app listens on.", null, { s: "number" }), name: val("Optional name, usable as targetPort."), protocol: val("TCP (default), UDP or SCTP.", ["TCP", "UDP"]) })),
  env: arr("Environment variables.", o("One variable.", { name: val("Variable name."), value: val("Literal value (strings: quote numbers)."), valueFrom: o("Read the value from somewhere else.", { secretKeyRef: o("A key in a Secret.", { name: val("Secret name."), key: val("Key in the Secret.") }), configMapKeyRef: o("A key in a ConfigMap.", { name: val("ConfigMap name."), key: val("Key in the ConfigMap.") }), fieldRef: o("A field of the pod.", { fieldPath: val("e.g. metadata.name, status.podIP.") }) }) })),
  envFrom: arr("Import every key of a ConfigMap or Secret as variables.", o("A source.", { configMapRef: o("A ConfigMap.", { name: val("ConfigMap name.") }), secretRef: o("A Secret.", { name: val("Secret name.") }) })),
  resources,
  livenessProbe: probe("If this fails, the container is restarted."),
  readinessProbe: probe("While this fails, the pod gets no traffic from Services."),
  startupProbe: probe("Holds off the other probes until the app has started (slow starters)."),
  volumeMounts: arr("Where volumes appear inside the container.", o("A mount.", { name: val("Name of a volume in spec.volumes."), mountPath: val("Path inside the container, e.g. /data."), readOnly: val("Mount read-only.", ["true", "false"]), subPath: val("Mount only this sub-path of the volume.") })),
  securityContext: o("Security settings for this container.", { runAsNonRoot: val("Refuse to start as root.", ["true", "false"]), runAsUser: val("UID to run as.", null, { s: "number" }), readOnlyRootFilesystem: val("Make the image's filesystem read-only.", ["true", "false"]), allowPrivilegeEscalation: val("Allow setuid etc.", ["false", "true"]), capabilities: o("Linux capabilities.", { drop: arr("Capabilities to drop, e.g. ALL.", val("A capability.", ["ALL"])), add: arr("Capabilities to add.", val("A capability.")) }) })
});
const podSpec = o("What runs in each pod.", {
  containers: arr("The app containers.", container),
  initContainers: arr("Containers that run to completion before the app containers start.", container),
  volumes: arr("Volumes the containers can mount.", o("A volume.", { name: val("Volume name (referenced by volumeMounts)."), persistentVolumeClaim: o("Use a PVC.", { claimName: val("PVC name.") }), configMap: o("Files from a ConfigMap.", { name: val("ConfigMap name.") }), secret: o("Files from a Secret.", { secretName: val("Secret name.") }), emptyDir: o("Scratch space that lives as long as the pod.", {}) })),
  serviceAccountName: val("ServiceAccount (identity) the pod runs as."),
  imagePullSecrets: arr("Secrets with registry credentials.", o("A secret.", { name: val("Secret name.") })),
  restartPolicy: val("What to do when containers exit.", ["Always", "OnFailure", "Never"]),
  nodeSelector: map("Only schedule on nodes with these labels."),
  terminationGracePeriodSeconds: val("Seconds between SIGTERM and SIGKILL on shutdown.", null, { s: "number" }),
  securityContext: o("Pod-wide security settings.", { runAsNonRoot: val("Refuse root.", ["true", "false"]), runAsUser: val("UID.", null, { s: "number" }), fsGroup: val("Group that owns mounted volumes.", null, { s: "number" }) }),
  tolerations: arr("Allow scheduling onto tainted nodes.", o("A toleration.", { key: val("Taint key."), operator: val("Match operator.", ["Equal", "Exists"]), value: val("Taint value."), effect: val("Taint effect.", ["NoSchedule", "PreferNoSchedule", "NoExecute"]) })),
  affinity: o("Advanced placement rules (node and pod affinity).", {})
});
const meta = o("Name, namespace, labels and annotations.", { name: val("Object name (lowercase, dashes)."), namespace: val("Namespace (default if omitted)."), labels: map("Key/value labels used by selectors."), annotations: map("Free-form metadata for tools.") });
const template = o("The pod template: labels + pod spec.", { metadata: o("Pod metadata.", { labels: map("Must match the selector.") }), spec: podSpec });
const selector = o("Which pods belong to this object.", { matchLabels: map("Labels the pods must have (must match template.metadata.labels).") });
CI.k8sSpec = {
  Deployment: o("Desired state of the Deployment.", { replicas: val("How many pods to run.", null, { s: "number" }), selector, template, strategy: o("How updates roll out.", { type: val("Update strategy.", ["RollingUpdate", "Recreate"]), rollingUpdate: o("Rolling update tuning.", { maxSurge: val("Extra pods allowed during an update (number or %)."), maxUnavailable: val("Pods allowed to be unavailable during an update.") }) }), revisionHistoryLimit: val("Old ReplicaSets to keep for rollbacks.", null, { s: "number" }), minReadySeconds: val("Seconds a new pod must be Ready before counting as available.", null, { s: "number" }) }),
  StatefulSet: o("Desired state of the StatefulSet.", { serviceName: val("Headless Service that gives pods stable DNS names."), replicas: val("How many pods.", null, { s: "number" }), selector, template, volumeClaimTemplates: arr("A PVC per pod, created from this template.", o("A claim template.", { metadata: o("Claim name.", { name: val("Claim name prefix (claim = NAME-POD).") }), spec: o("Claim spec.", { accessModes: arr("Access modes.", val("Mode.", ["ReadWriteOnce", "ReadOnlyMany", "ReadWriteMany"])), storageClassName: val("StorageClass to use."), resources: o("Size.", { requests: o("Requested size.", { storage: val("Size, e.g. 1Gi.") }) }) }) })), podManagementPolicy: val("Start pods in order, or all at once.", ["OrderedReady", "Parallel"]) }),
  Service: o("How to reach a set of pods.", { type: val("How the Service is exposed.", ["ClusterIP", "NodePort", "LoadBalancer", "ExternalName"]), selector: map("Send traffic to Ready pods with these labels."), ports: arr("Ports the Service exposes.", o("A port.", { name: val("Port name."), port: val("Port on the Service.", null, { s: "number" }), targetPort: val("Container port (number or name) traffic goes to."), protocol: val("Protocol.", ["TCP", "UDP"]), nodePort: val("Port on every node (NodePort type, 30000-32767).", null, { s: "number" }) })), clusterIP: val("Fixed IP, or None for a headless Service.", ["None"]) }),
  Ingress: o("HTTP routing into the cluster.", { ingressClassName: val("Which ingress controller handles this.", ["nginx"]), rules: arr("Routing rules.", o("A rule.", { host: val("Host name to match, e.g. shop.catshop.example."), http: o("HTTP paths.", { paths: arr("Paths.", o("A path.", { path: val("URL path, e.g. /."), pathType: val("How the path matches.", ["Prefix", "Exact", "ImplementationSpecific"]), backend: o("Where to send it.", { service: o("A Service.", { name: val("Service name."), port: o("Service port.", { number: val("Port number.", null, { s: "number" }) }) }) }) })) }) })), tls: arr("TLS settings.", o("A TLS block.", { hosts: arr("Hosts covered.", val("A host.")), secretName: val("Secret with the certificate.") })) }),
  HorizontalPodAutoscaler: o("Autoscaling settings.", { scaleTargetRef: o("What to scale.", { apiVersion: val("API of the target.", ["apps/v1"]), kind: val("Kind of the target.", ["Deployment", "StatefulSet"]), name: val("Name of the target.") }), minReplicas: val("Never fewer than this.", null, { s: "number" }), maxReplicas: val("Never more than this.", null, { s: "number" }), metrics: arr("What to scale on.", o("A metric.", { type: val("Metric type.", ["Resource", "Pods", "External"]), resource: o("A resource metric.", { name: val("Resource.", ["cpu", "memory"]), target: o("Target.", { type: val("Target type.", ["Utilization", "AverageValue"]), averageUtilization: val("Target % of the request.", null, { s: "number" }) }) }) })) }),
  PersistentVolumeClaim: o("A request for storage.", { accessModes: arr("Access modes.", val("Mode.", ["ReadWriteOnce", "ReadOnlyMany", "ReadWriteMany"])), storageClassName: val("StorageClass (standard on kind).", ["standard"]), resources: o("Size.", { requests: o("Requested size.", { storage: val("e.g. 1Gi.") }) }) }),
  Application: o("An Argo CD application: sync a Git path to a cluster.", { project: val("Argo CD project.", ["default"]), source: o("Where the manifests are.", { repoURL: val("Git repository URL."), targetRevision: val("Branch, tag or commit.", ["main", "HEAD"]), path: val("Folder inside the repo.") }), destination: o("Where to deploy.", { server: val("Cluster API URL.", ["https://kubernetes.default.svc"]), namespace: val("Namespace.") }), syncPolicy: o("Sync behaviour.", { automated: o("Sync automatically.", { prune: val("Delete resources removed from Git.", ["true", "false"]), selfHeal: val("Undo manual changes in the cluster.", ["true", "false"]) }) }) })
};
CI.k8sTop = {
  apiVersion: val("API group/version for this kind.", ["v1", "apps/v1", "networking.k8s.io/v1", "autoscaling/v2", "rbac.authorization.k8s.io/v1", "argoproj.io/v1alpha1"]),
  kind: val("The type of object.", ["Deployment", "Service", "ConfigMap", "Secret", "Ingress", "StatefulSet", "PersistentVolumeClaim", "HorizontalPodAutoscaler", "Namespace", "ServiceAccount", "Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding", "Pod", "Application"]),
  metadata: meta
};
CI.k8sExtra = {
  ConfigMap: { data: map("Configuration keys and values (strings).") },
  Secret: { type: val("Secret type.", ["Opaque", "kubernetes.io/tls", "kubernetes.io/dockerconfigjson"]), data: map("Base64-encoded values."), stringData: map("Plain values; Kubernetes encodes them for you.") },
  Role: { rules: arr("What's allowed (in this namespace).", o("A rule.", { apiGroups: arr("API groups: \"\" for core, apps, batch…", val("A group.", ["\"\"", "apps", "batch", "networking.k8s.io"])), resources: arr("Resources.", val("A resource.", ["pods", "pods/log", "deployments", "services", "configmaps", "secrets"])), verbs: arr("Allowed actions.", val("A verb.", ["get", "list", "watch", "create", "update", "patch", "delete"])), resourceNames: arr("Limit to these names.", val("A name.")) })) },
  RoleBinding: { roleRef: o("The Role or ClusterRole to grant.", { apiGroup: val("Always rbac.authorization.k8s.io.", ["rbac.authorization.k8s.io"]), kind: val("Role or ClusterRole.", ["Role", "ClusterRole"]), name: val("Its name.") }), subjects: arr("Who gets it.", o("A subject.", { kind: val("Subject kind.", ["ServiceAccount", "User", "Group"]), name: val("Name."), namespace: val("Namespace (ServiceAccounts).") })) }
};
CI.k8sExtra.ClusterRole = CI.k8sExtra.Role; CI.k8sExtra.ClusterRoleBinding = CI.k8sExtra.RoleBinding;
CI.kindCluster = o("A kind cluster config.", { kind: val("Cluster.", ["Cluster"]), apiVersion: val("kind's config API.", ["kind.x-k8s.io/v1alpha4"]), name: val("Cluster name."), nodes: arr("Nodes (containers) in the cluster.", o("A node.", { role: val("Node role.", ["control-plane", "worker"]), extraPortMappings: arr("Expose node ports on your laptop.", o("A mapping.", { containerPort: val("Port on the node.", null, { s: "number" }), hostPort: val("Port on your laptop.", null, { s: "number" }), protocol: val("Protocol.", ["TCP"]) })) })) });

/* ---------- Docker Compose ---------- */
CI.compose = o("A Compose file.", {
  name: val("Project name (default: the folder name)."),
  services: map("The containers that make up the app.", o("A service.", {
    image: val("Image to run.", ["postgres:16-alpine", "redis:7-alpine", "caddy:2", "nginx:1.27-alpine", "node:22-alpine"]),
    build: o("Build the image from a Dockerfile (or just a path).", { context: val("Folder sent to the build."), dockerfile: val("Dockerfile path."), args: map("Build arguments.") }),
    container_name: val("Fixed container name (makes scaling impossible)."),
    command: val("Override the image's command."),
    ports: arr("Publish ports: \"HOST:CONTAINER\" (only what outside must reach).", val("A mapping, e.g. \"8080:3000\".")),
    expose: arr("Ports reachable by other services only (documentation).", val("A port.")),
    environment: map("Environment variables."),
    env_file: arr("Files with KEY=value lines.", val("A file, e.g. .env.")),
    volumes: arr("Mounts: named volumes (data) or ./paths (config).", val("e.g. dbdata:/var/lib/postgresql/data")),
    depends_on: map("Start after these services (with condition: service_healthy, wait for health).", o("A dependency.", { condition: val("What to wait for.", ["service_started", "service_healthy", "service_completed_successfully"]) })),
    restart: val("Restart policy.", ["unless-stopped", "always", "on-failure", "no"]),
    healthcheck: o("How Docker checks the service is healthy.", { test: val("Command, e.g. [\"CMD\", \"pg_isready\", \"-U\", \"postgres\"]."), interval: val("Time between checks, e.g. 10s."), timeout: val("Time before a check fails, e.g. 5s."), retries: val("Failures before unhealthy.", null, { s: "number" }), start_period: val("Grace period after start, e.g. 30s.") }),
    networks: arr("Networks to join.", val("A network name.")),
    user: val("User to run as, e.g. node or 1000:1000."),
    working_dir: val("Working directory."),
    labels: map("Labels."),
    deploy: o("Resource limits and replicas.", { replicas: val("How many copies.", null, { s: "number" }), resources: o("Limits.", { limits: o("Ceilings.", { cpus: val("e.g. \"0.5\"."), memory: val("e.g. 512M.") }) }) })
  })),
  volumes: map("Named volumes (data that survives containers).", o("A volume.", {})),
  networks: map("Networks (Compose makes a default one).", o("A network.", { driver: val("Driver.", ["bridge"]) }))
});

/* ---------- GitHub Actions ---------- */
const step = o("A step.", {
  name: val("Shown in the logs."),
  uses: val("An action to run, pinned to a version.", ["actions/checkout@v5", "actions/setup-node@v5", "docker/login-action@v3", "docker/build-push-action@v6", "docker/setup-buildx-action@v3", "aquasecurity/trivy-action@0.28.0", "aws-actions/configure-aws-credentials@v4", "appleboy/ssh-action@v1"]),
  with: map("Inputs for the action."),
  run: val("Shell commands (use | for several lines)."),
  env: map("Environment for this step."),
  id: val("ID to reference outputs: steps.ID.outputs.X."),
  if: val("Run only if this expression is true, e.g. github.ref == 'refs/heads/main'."),
  "working-directory": val("Directory to run in."),
  "continue-on-error": val("Don't fail the job if this step fails.", ["true", "false"])
});
CI.gha = o("A GitHub Actions workflow.", {
  name: val("Workflow name."),
  on: o("What triggers the workflow.", { push: o("On push.", { branches: arr("Branches.", val("A branch.", ["main"])), tags: arr("Tags, e.g. v*.", val("A pattern.")), paths: arr("Only when these paths change.", val("A glob.")) }), pull_request: o("On pull requests.", { branches: arr("Target branches.", val("A branch.", ["main"])) }), workflow_dispatch: o("Manual run button.", {}), schedule: arr("Cron schedules (UTC).", o("A schedule.", { cron: val("e.g. \"0 3 * * *\".") })) }),
  permissions: o("Token permissions (least privilege).", { contents: val("Repo contents.", ["read", "write", "none"]), packages: val("GitHub Packages (ghcr.io).", ["read", "write", "none"]), "id-token": val("OIDC tokens (cloud login without keys).", ["write", "none"]), "pull-requests": val("Pull requests.", ["read", "write", "none"]) }),
  env: map("Environment for every job."),
  concurrency: o("Avoid overlapping runs.", { group: val("Runs in the same group queue/cancel."), "cancel-in-progress": val("Cancel the older run.", ["true", "false"]) }),
  jobs: map("The jobs in this workflow.", o("A job.", {
    name: val("Job name."),
    "runs-on": val("Runner type.", ["ubuntu-latest", "ubuntu-24.04"]),
    needs: val("Jobs that must finish first."),
    if: val("Run only if this expression is true."),
    environment: val("Deployment environment (approvals, secrets).", ["staging", "production"]),
    permissions: o("Token permissions for this job.", { contents: val("", ["read", "write", "none"]), packages: val("", ["read", "write", "none"]), "id-token": val("", ["write", "none"]) }),
    env: map("Environment for this job."),
    "timeout-minutes": val("Cancel after this long.", null, { s: "number" }),
    strategy: o("Matrix builds.", { matrix: map("Variables to combine."), "fail-fast": val("Stop others when one fails.", ["true", "false"]) }),
    services: map("Side containers (databases for tests).", o("A service container.", { image: val("Image."), ports: arr("Ports.", val("A mapping.")), env: map("Environment.") })),
    steps: arr("The steps, in order.", step)
  }))
});

/* ---------- Ansible, Prometheus rules ---------- */
const task = o("A task.", { name: val("What it does (shown in output)."), apt: o("Install packages (Debian/Ubuntu).", { name: val("Package(s)."), state: val("State.", ["present", "latest", "absent"]), update_cache: val("apt update first.", ["true", "false"]) }), copy: o("Copy a file.", { src: val("Local file."), dest: val("Destination path."), mode: val("Permissions, e.g. \"0644\"."), owner: val("Owner.") }), template: o("Render a Jinja2 template.", { src: val("Template file."), dest: val("Destination.") }), service: o("Manage a service.", { name: val("Service name."), state: val("State.", ["started", "stopped", "restarted", "reloaded"]), enabled: val("Start at boot.", ["true", "false"]) }), user: o("Manage a user.", { name: val("User name."), groups: val("Groups."), shell: val("Login shell.") }), file: o("Files and folders.", { path: val("Path."), state: val("State.", ["directory", "file", "absent", "link"]), mode: val("Permissions.") }), command: val("Run a command (not idempotent: prefer modules)."), shell: val("Run through a shell (not idempotent)."), become: val("Use sudo.", ["true", "false"]), notify: val("Handler to run if this changed."), when: val("Condition.") });
CI.ansible = arr("A playbook: a list of plays.", o("A play.", { name: val("Play name."), hosts: val("Inventory group or host.", ["all", "web"]), become: val("Use sudo for every task.", ["true", "false"]), vars: map("Variables."), tasks: arr("Tasks, in order.", task), handlers: arr("Tasks that run when notified.", task) }));
CI.promRules = o("Prometheus alerting rules.", { groups: arr("Rule groups.", o("A group.", { name: val("Group name."), rules: arr("Rules.", o("A rule.", { alert: val("Alert name, e.g. HighErrorRate."), expr: val("PromQL condition, e.g. rate(http_requests_total{status=~\"5..\"}[5m]) > 0.05."), for: val("How long it must be true before firing, e.g. 5m."), labels: o("Labels for routing.", { severity: val("Severity.", ["page", "critical", "warning", "info"]) }), annotations: o("Text for humans.", { summary: val("One line."), description: val("Details."), runbook_url: val("Link to the runbook.") }) })) })) });

/* ---------- line-based formats ---------- */
CI.lineKeys = {
  dockerfile: [["FROM", "Base image (use a small, pinned one). FROM img AS name starts a stage."], ["RUN", "Run a command while building (creates a layer)."], ["COPY", "Copy files from the build context (or --from=stage)."], ["ADD", "Like COPY, plus URLs and auto-extracting tar files. Prefer COPY."], ["WORKDIR", "Set the working directory (creates it)."], ["ENV", "Set an environment variable for build and runtime."], ["ARG", "A build-time variable (docker build --build-arg)."], ["EXPOSE", "Document the port the app listens on."], ["USER", "Run as this user (not root!)."], ["CMD", "Default command, JSON form: [\"node\", \"server.js\"]."], ["ENTRYPOINT", "The executable that always runs."], ["HEALTHCHECK", "How Docker checks the container is healthy."], ["LABEL", "Metadata, e.g. org.opencontainers.image.source."], ["VOLUME", "Mark a path as a volume."]],
  nginx: [["server", "A virtual server: server { listen ...; server_name ...; }"], ["listen", "Port (and options): listen 80; listen 443 ssl;"], ["server_name", "Host names this server answers."], ["location", "Settings for a URL path: location /api/ { ... }"], ["proxy_pass", "Forward to an upstream: proxy_pass http://127.0.0.1:3000;"], ["proxy_set_header", "Set a header for the upstream, e.g. Host $host."], ["proxy_read_timeout", "How long to wait for the upstream's response (default 60s)."], ["upstream", "A group of backend servers for load balancing."], ["root", "Folder to serve files from."], ["index", "Default file names."], ["try_files", "Try files in order, e.g. $uri /index.html."], ["return", "Return a status (and URL): return 301 https://$host$request_uri;"], ["include", "Include another file."], ["ssl_certificate", "Path to the certificate (fullchain)."], ["ssl_certificate_key", "Path to the private key."], ["add_header", "Add a response header."], ["client_max_body_size", "Max upload size, e.g. 10m."], ["gzip", "Compress responses: on/off."]],
  caddy: [["reverse_proxy", "Forward requests: reverse_proxy web:3000"], ["respond", "Reply with fixed text: respond \"OK\" 200"], ["file_server", "Serve static files."], ["root", "Site root: root * /srv/www"], ["encode", "Compression: encode gzip zstd"], ["header", "Set response headers."], ["tls", "TLS options, e.g. an email for ACME."], ["redir", "Redirect: redir https://example.com{uri}"], ["handle", "Route a path to directives."], ["handle_path", "Like handle, and strips the path prefix."], ["log", "Enable access logging."]],
  sshd: [["PermitRootLogin", "Allow root over SSH: no (recommended), prohibit-password, yes.", ["no", "prohibit-password", "yes"]], ["PasswordAuthentication", "Allow passwords (no = keys only).", ["no", "yes"]], ["PubkeyAuthentication", "Allow SSH keys.", ["yes", "no"]], ["KbdInteractiveAuthentication", "Keyboard-interactive auth (usually no).", ["no", "yes"]], ["Port", "Port sshd listens on (22)."], ["AllowUsers", "Only these users may log in."], ["MaxAuthTries", "Attempts per connection."], ["X11Forwarding", "Forward X11 (usually no).", ["no", "yes"]], ["ClientAliveInterval", "Seconds between keepalives."], ["Include", "Include other files (first value of a setting wins!)."]],
  logrotate: [["daily", "Rotate every day."], ["weekly", "Rotate every week."], ["monthly", "Rotate every month."], ["rotate", "How many old files to keep, e.g. rotate 7."], ["size", "Rotate when bigger than this, e.g. size 100M."], ["compress", "gzip old files."], ["delaycompress", "Don't compress the newest old file."], ["missingok", "No error if the log is missing."], ["notifempty", "Don't rotate empty files."], ["copytruncate", "Copy then empty the file (the app keeps its handle)."], ["create", "Create a new file: create 0640 user group."], ["postrotate", "Commands after rotating (until endscript)."], ["endscript", "Ends a postrotate/prerotate block."], ["sharedscripts", "Run scripts once for all matched files."]]
};
CI.unitKeys = {
  Unit: [["Description", "Human-readable name."], ["After", "Start after these units, e.g. network.target."], ["Requires", "Hard dependency."], ["Wants", "Soft dependency."]],
  Service: [["Type", "How systemd knows it started.", ["simple", "exec", "forking", "oneshot", "notify"]], ["User", "Run as this user."], ["Group", "Run as this group."], ["WorkingDirectory", "Directory to start in."], ["ExecStart", "Command to run (absolute path!)."], ["ExecReload", "Command for systemctl reload."], ["Restart", "When to restart.", ["always", "on-failure", "no"]], ["RestartSec", "Seconds to wait before restarting."], ["Environment", "Variables: Environment=PORT=3000"], ["EnvironmentFile", "File with KEY=value lines (- prefix = optional)."], ["MemoryMax", "Hard memory limit, e.g. 512M."], ["CPUQuota", "CPU limit, e.g. 50%."], ["StandardOutput", "Where stdout goes.", ["journal", "null"]]],
  Install: [["WantedBy", "Target that starts it at boot.", ["multi-user.target"]]],
  Timer: [["OnCalendar", "When to run, e.g. daily or *-*-* 03:00:00."], ["Persistent", "Catch up on missed runs.", ["true", "false"]], ["Unit", "The service to start."]]
};
CI.hclKeys = [["resource", "Something Terraform creates and manages: resource \"TYPE\" \"NAME\" { }"], ["data", "Read existing infrastructure: data \"TYPE\" \"NAME\" { }"], ["variable", "An input: variable \"name\" { type = string, default = ... }"], ["output", "A value to show/share: output \"name\" { value = ... }"], ["provider", "Configure a provider (credentials, region)."], ["module", "Use a reusable module."], ["locals", "Named expressions to avoid repetition."], ["terraform", "Settings: required_providers, backend."]];
CI.hclTypes = [["aws_instance", "An EC2 virtual machine.", ["ami", "instance_type", "count", "subnet_id", "vpc_security_group_ids", "key_name", "user_data", "tags"]], ["aws_security_group", "A firewall for instances.", ["name", "description", "vpc_id", "ingress", "egress", "tags"]], ["aws_lb", "An application/network load balancer.", ["name", "load_balancer_type", "subnets", "security_groups"]], ["aws_lb_target_group", "Targets behind a load balancer.", ["name", "port", "protocol", "vpc_id", "health_check"]], ["aws_lb_listener", "A port on a load balancer.", ["load_balancer_arn", "port", "protocol", "default_action"]], ["aws_lb_target_group_attachment", "Attach an instance to a target group.", ["target_group_arn", "target_id", "port"]], ["aws_s3_bucket", "An S3 bucket.", ["bucket", "tags"]], ["aws_dynamodb_table", "A DynamoDB table (often for state locks).", ["name", "billing_mode", "hash_key", "attribute"]], ["aws_vpc", "A virtual private network.", ["cidr_block", "tags"]], ["aws_subnet", "A subnet in a VPC.", ["vpc_id", "cidr_block", "availability_zone", "tags"]], ["aws_iam_role", "An IAM role.", ["name", "assume_role_policy"]]];

/* ---------- snippets ---------- */
CI.snippets = {
  k8s: [
    ["deployment", "Deployment", "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${1:app}\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: ${1:app}\n  template:\n    metadata:\n      labels:\n        app: ${1:app}\n    spec:\n      containers:\n        - name: ${1:app}\n          image: catshop:1.1\n          ports:\n            - containerPort: 3000\n          resources:\n            requests:\n              cpu: 100m\n              memory: 128Mi\n            limits:\n              memory: 256Mi\n          readinessProbe:\n            httpGet:\n              path: /health\n              port: 3000\n"],
    ["service", "Service", "apiVersion: v1\nkind: Service\nmetadata:\n  name: ${1:app}\nspec:\n  selector:\n    app: ${1:app}\n  ports:\n    - port: 80\n      targetPort: 3000\n"],
    ["configmap", "ConfigMap", "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${1:app-config}\ndata:\n  LOG_LEVEL: info\n"],
    ["secret", "Secret", "apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${1:app-secret}\ntype: Opaque\nstringData:\n  PASSWORD: change-me\n"],
    ["ingress", "Ingress", "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: ${1:app}\nspec:\n  ingressClassName: nginx\n  rules:\n    - host: shop.catshop.example\n      http:\n        paths:\n          - path: /\n            pathType: Prefix\n            backend:\n              service:\n                name: ${1:app}\n                port:\n                  number: 80\n"],
    ["hpa", "HorizontalPodAutoscaler", "apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: ${1:app}\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: ${1:app}\n  minReplicas: 2\n  maxReplicas: 8\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 50\n"],
    ["statefulset", "StatefulSet with a volume", "apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: ${1:db}\nspec:\n  serviceName: ${1:db}\n  replicas: 1\n  selector:\n    matchLabels:\n      app: ${1:db}\n  template:\n    metadata:\n      labels:\n        app: ${1:db}\n    spec:\n      containers:\n        - name: ${1:db}\n          image: redis:7-alpine\n          volumeMounts:\n            - name: data\n              mountPath: /data\n  volumeClaimTemplates:\n    - metadata:\n        name: data\n      spec:\n        accessModes: [\"ReadWriteOnce\"]\n        resources:\n          requests:\n            storage: 1Gi\n"],
    ["pvc", "PersistentVolumeClaim", "apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: ${1:data}\nspec:\n  accessModes: [\"ReadWriteOnce\"]\n  resources:\n    requests:\n      storage: 1Gi\n"],
    ["role", "Role", "apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: ${1:deployer}\n  namespace: default\nrules:\n  - apiGroups: [\"apps\"]\n    resources: [\"deployments\"]\n    verbs: [\"get\", \"list\", \"patch\"]\n"],
    ["rolebinding", "RoleBinding", "apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: ${1:deployer}\n  namespace: default\nroleRef:\n  apiGroup: rbac.authorization.k8s.io\n  kind: Role\n  name: ${1:deployer}\nsubjects:\n  - kind: ServiceAccount\n    name: ${1:deployer}\n    namespace: default\n"]
  ],
  compose: [["compose", "Compose: app + Postgres", "services:\n  web:\n    image: ${1:catshop:1.1}\n    ports:\n      - \"8080:3000\"\n    environment:\n      DATABASE_URL: postgres://app:secret@db:5432/app\n    depends_on:\n      db:\n        condition: service_healthy\n    restart: unless-stopped\n\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_USER: app\n      POSTGRES_PASSWORD: secret\n      POSTGRES_DB: app\n    volumes:\n      - dbdata:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD\", \"pg_isready\", \"-U\", \"app\"]\n      interval: 5s\n      retries: 10\n    restart: unless-stopped\n\nvolumes:\n  dbdata:\n"], ["service", "A service", "  ${1:name}:\n    image: \n    restart: unless-stopped\n"]],
  gha: [["workflow", "CI workflow", "name: ${1:CI}\n\non:\n  push:\n    branches: [main]\n  pull_request:\n\npermissions:\n  contents: read\n\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v5\n      - uses: actions/setup-node@v5\n        with:\n          node-version: 22\n      - run: npm ci\n      - run: npm test\n"], ["checkout", "Checkout step", "- uses: actions/checkout@v5\n"], ["docker-build-push", "Build and push an image", "- uses: docker/login-action@v3\n  with:\n    registry: ghcr.io\n    username: ${{ github.actor }}\n    password: ${{ secrets.GITHUB_TOKEN }}\n- uses: docker/build-push-action@v6\n  with:\n    push: true\n    tags: ghcr.io/${{ github.repository }}:${{ github.sha }}\n"]],
  dockerfile: [["node", "Node.js multi-stage, non-root", "FROM node:22-alpine AS build\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\n\nFROM node:22-alpine\nWORKDIR /app\nCOPY --from=build /app .\nUSER node\nEXPOSE 3000\nHEALTHCHECK CMD wget -qO- http://localhost:3000/health || exit 1\nCMD [\"node\", \"server.js\"]\n"]],
  nginx: [["server", "Reverse proxy server block", "server {\n    listen 80;\n    server_name ${1:example.com};\n\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_set_header Host $host;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Forwarded-Proto $scheme;\n    }\n}\n"], ["upstream", "Load-balanced upstream", "upstream ${1:app} {\n    server 10.0.0.11:3000;\n    server 10.0.0.12:3000;\n}\n"]],
  caddy: [["site", "Site with HTTPS + reverse proxy", "${1:shop.example} {\n\treverse_proxy web:3000\n}\n"]],
  unit: [["service", "systemd service", "[Unit]\nDescription=${1:My app}\nAfter=network.target\n\n[Service]\nUser=deploy\nWorkingDirectory=/opt/app\nExecStart=/usr/bin/node /opt/app/server.js\nRestart=always\nEnvironment=PORT=3000\n\n[Install]\nWantedBy=multi-user.target\n"]],
  hcl: [["instance", "aws_instance", "resource \"aws_instance\" \"${1:web}\" {\n  ami           = \"ami-0sim123ubuntu\"\n  instance_type = \"t3.micro\"\n\n  tags = {\n    Name = \"${1:web}\"\n  }\n}\n"], ["variable", "variable", "variable \"${1:name}\" {\n  type    = string\n  default = \"\"\n}\n"], ["output", "output", "output \"${1:name}\" {\n  value = \n}\n"]],
  logrotate: [["logrotate", "logrotate block", "/var/log/${1:app}/*.log {\n    daily\n    rotate 7\n    compress\n    delaycompress\n    missingok\n    notifempty\n    copytruncate\n}\n"]],
  ansible: [["playbook", "Playbook", "- name: ${1:Configure web servers}\n  hosts: all\n  become: true\n  tasks:\n    - name: Install nginx\n      apt:\n        name: nginx\n        state: present\n        update_cache: true\n    - name: Start nginx\n      service:\n        name: nginx\n        state: started\n        enabled: true\n"]],
  prom: [["alert", "Alert rule", "groups:\n  - name: ${1:catshop}\n    rules:\n      - alert: HighErrorRate\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[5m])) / sum(rate(http_requests_total[5m])) > 0.05\n        for: 5m\n        labels:\n          severity: page\n        annotations:\n          summary: More than 5% of requests are failing\n"]]
};
}
