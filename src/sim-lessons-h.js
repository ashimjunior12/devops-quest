/* ===================== Academy notes: Phase 3, Kubernetes in depth ===================== */

Object.assign(Sim.notes, {
  "s8-resources": {
    tldr: "Requests reserve CPU and memory so the scheduler can place a pod; limits cap them. Too-big requests leave pods Pending; too-small memory limits get pods OOMKilled.",
    like: "A request is booking a table for 4 at a restaurant: they only seat you if 4 seats are free. A limit is the bouncer throwing you out if you take up more than you're allowed.",
    points: [
      "`requests` are reserved on a node; the scheduler only places a pod where they fit.",
      "No node with room → Pending, with \"Insufficient cpu/memory\" in the events.",
      "`limits` are a ceiling. Too much CPU = slowed down. Too much memory = killed.",
      "OOMKilled shows as Last State: Terminated, Reason: OOMKilled, Exit Code: 137.",
      "137 = 128 + 9: killed by SIGKILL.",
      "CPU: `500m` = half a core. Memory: `256Mi` (powers of two).",
      "`kubectl top pods` (needs metrics-server) shows real use. Size from that.",
      "Memory limit should be above the peak; requests near normal use."
    ],
    words: [["Request", "what's reserved for a container"], ["Limit", "the most a container may use"], ["OOMKilled", "killed for using too much memory"], ["Pending", "not yet placed on a node"], ["metrics-server", "collects CPU and memory per pod"]],
    watch: ["Setting only limits also sets requests to the same values.", "`M` and `Mi` are different units."]
  },
  "s8-svcdebug": {
    tldr: "A Service sends traffic to Ready pods whose labels match its selector, on its targetPort. Check endpoints, labels and ports, and use `service.namespace` across namespaces.",
    like: "A Service is a team's group email address. The selector decides who's on the list; the targetPort is which desk they sit at. Wrong list or wrong desk, and no one gets the mail.",
    points: [
      "Services find pods by labels (the selector), not by name.",
      "`kubectl get endpoints NAME` shows which pod IPs it sends to. `<none>` = no match.",
      "Compare the selector (`kubectl get svc -o yaml`) with pod labels (`--show-labels`).",
      "`targetPort` must be the port the container really listens on.",
      "Only Ready pods become endpoints.",
      "DNS name: `service.namespace.svc.cluster.local`. Same namespace: just `service`.",
      "From another namespace use `service.namespace`, e.g. `api.backend`.",
      "Test from inside: `kubectl exec -n web deploy/frontend -- wget -qO- http://api.backend/health`."
    ],
    words: [["Selector", "labels a Service uses to find pods"], ["Endpoints", "the pod IPs behind a Service"], ["targetPort", "the container port traffic goes to"], ["Namespace", "a folder-like group of Kubernetes objects"], ["CoreDNS", "the cluster's DNS server"]],
    watch: ["Pods Running but not Ready don't get traffic.", "Namespaces don't block traffic; NetworkPolicies do."]
  },
  "s8-hpa": {
    tldr: "The HorizontalPodAutoscaler adds pods when average CPU (as a % of the request) is above the target, and removes them slowly when it falls.",
    like: "Like a shop manager opening more tills when the queues grow, and closing them only after it's been quiet for a while.",
    points: [
      "`kubectl autoscale deployment X --cpu-percent=50 --min=2 --max=8` creates an HPA.",
      "It needs metrics-server to read CPU.",
      "It needs a CPU request on the pods; otherwise TARGETS shows `<unknown>`.",
      "Utilisation = CPU used ÷ CPU requested.",
      "desired = current × (current % ÷ target %), rounded up, within min and max.",
      "It scales out fast and waits 5 minutes before scaling in (to avoid flapping).",
      "A busybox pod running a wget loop is the classic way to create load.",
      "`kubectl get hpa` and `kubectl describe hpa` show what it decided and why."
    ],
    words: [["HPA", "HorizontalPodAutoscaler: changes the replica count"], ["Utilisation", "use as a percentage of the request"], ["Stabilisation window", "how long it waits before scaling in"], ["Flapping", "scaling up and down over and over"]],
    watch: ["No CPU request = no autoscaling.", "maxReplicas protects your database and your bill: set it."]
  },
  "s8-storage": {
    tldr: "Data inside a pod disappears with it. Use a PersistentVolumeClaim, and a StatefulSet for stateful apps: stable pod names and a volume per pod.",
    like: "A pod is a hotel room: anything you leave behind is cleaned away when you check out. A persistent volume is your own storage locker that stays yours whichever room you get.",
    points: [
      "Pods are replaced all the time; their own files go with them.",
      "A PVC asks for storage (size, access mode). A PV is the actual disk bound to it.",
      "A StorageClass creates volumes automatically (dynamic provisioning).",
      "Mount the claim into the container with `volumeMounts` (e.g. `/data`).",
      "StatefulSet pods have stable names: carts-0 comes back as carts-0.",
      "`volumeClaimTemplates` give each pod its own PVC (data-carts-0).",
      "Deleting a StatefulSet keeps its PVCs; delete them on purpose.",
      "`kubectl get pvc` shows Pending until a pod uses it, then Bound."
    ],
    words: [["PV", "PersistentVolume: a real piece of storage"], ["PVC", "PersistentVolumeClaim: a request for storage"], ["StorageClass", "how volumes are created"], ["StatefulSet", "runs pods with stable names and their own volumes"], ["Reclaim policy", "what happens to the disk when the claim is deleted"]],
    watch: ["A Deployment with one shared volume and several replicas can corrupt data.", "Back up volumes: a PVC is not a backup."]
  }
});
