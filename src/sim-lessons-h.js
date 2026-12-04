/* ===================== Academy lessons + notes: Phase 3, Kubernetes in depth ===================== */
Object.assign(Sim.lessons, {
  "s8-resources": { min: 10, goal: "Set CPU and memory requests and limits from real data, and read Pending and OOMKilled correctly.", sections: [
    ["Requests: what the scheduler reserves", "Every container can declare `resources.requests`: the CPU and memory it needs. The **scheduler** only places a pod on a node with that much *unreserved* capacity left. Requests are a promise, not a measurement: a pod requesting 2 CPUs reserves them even when idle.\n\nIf no node has room, the pod stays **Pending** and `kubectl describe pod` shows an event like `0/3 nodes are available: 2 Insufficient cpu`. Fix: request less, free space (scale something down) or add nodes."],
    ["Limits: the ceiling", "`resources.limits` caps what a container may use:\n\n- **CPU over the limit is throttled**: the container just runs slower\n- **Memory over the limit is killed**: the kernel's OOM killer stops it (`Reason: OOMKilled`, `Exit Code: 137`), and the kubelet restarts it, leading to `CrashLoopBackOff`\n\nIf you only set limits, requests default to the same values."],
    ["Units", "- CPU: `1` = one core, `500m` = half a core (m = millicores)\n- Memory: `Mi` / `Gi` are powers of two (`256Mi`); `M` / `G` are powers of ten. Mixing them up is a common typo.\n\nQoS classes follow from what you set: **Guaranteed** (requests = limits), **Burstable** (some set), **BestEffort** (nothing set; first to be evicted when a node runs short)."],
    ["Sizing from data", "1. Install **metrics-server** and watch `kubectl top pods` under normal and busy load\n2. Set the memory **request** near typical use and the memory **limit** with headroom above the peak (memory can't be throttled, only killed)\n3. Set a CPU request near typical use; many teams leave CPU limits off to avoid throttling, or set them generously\n4. Revisit after real traffic: dashboards of usage vs requests show waste and risk\n\nExit codes over 128 mean \"killed by signal (code - 128)\": 137 = 128 + 9 = SIGKILL."],
    ["Troubleshooting checklist", "- **Pending**: `kubectl describe pod` → Events (Insufficient cpu/memory, taints, a PVC not bound, node selector)\n- **Restarting**: `kubectl describe pod` → Last State (OOMKilled? Error with exit code?) and `kubectl logs --previous`\n- **Slow**: CPU throttling at the limit; compare `kubectl top` with the limit\n- **Node pressure**: `kubectl describe node` shows allocated requests vs capacity"]
  ], cmds: [["kubectl describe pod NAME", "events, Last State, limits"], ["resources: requests / limits", "reserve / cap CPU and memory"], ["kubectl top pods · kubectl top nodes", "real usage (needs metrics-server)"], ["kubectl get events --sort-by=.lastTimestamp", "what happened, in order"], ["kubectl apply -f file.yaml", "apply new sizes"]] },
  "s8-svcdebug": { min: 9, goal: "Debug a Service from DNS to selector to targetPort, across namespaces.", sections: [
    ["How a Service finds pods", "A Service doesn't point at pods by name. It has a **selector** (labels), and Kubernetes keeps an **Endpoints** list of the IPs of *Ready* pods whose labels match. Traffic to the Service's ClusterIP and `port` goes to one of those endpoints on the **targetPort**.\n\nSo three things must line up: the selector matches the pod labels, the pods are Ready, and `targetPort` equals the port the container listens on."],
    ["Reading the clues", "- `kubectl get endpoints NAME` shows `<none>`: the selector matches no Ready pod. Compare `kubectl get svc NAME -o yaml` with `kubectl get pods --show-labels`\n- Endpoints exist but connections are refused or reset: `targetPort` is wrong (or the app listens on 127.0.0.1)\n- `could not resolve host`: wrong name or namespace\n- Works from one pod but not another: a NetworkPolicy, or a different namespace without the `.namespace` suffix"],
    ["Cluster DNS and namespaces", "CoreDNS gives every Service a name: `SERVICE.NAMESPACE.svc.cluster.local`. In the same namespace, `api` is enough; from another namespace, use `api.backend` (or the full name). Namespaces separate teams and environments, but they don't block traffic by themselves; NetworkPolicies do that."],
    ["Testing from inside", "The real test runs from where the caller lives: `kubectl exec -n web deploy/frontend -- wget -qO- http://api.backend/health`. A temporary debug pod works too: `kubectl run tmp --rm -it --image=busybox -- sh`. Work along the path: DNS name → Service → Endpoints → pod → container port."]
  ], cmds: [["kubectl get endpoints NAME -n NS", "who the Service sends to"], ["kubectl get pods -n NS --show-labels", "pod labels"], ["kubectl get svc NAME -n NS -o yaml", "selector, port, targetPort"], ["kubectl exec -n NS deploy/X -- wget -qO- URL", "test from a pod"], ["SERVICE.NAMESPACE.svc.cluster.local", "the full DNS name"]] },
  "s8-hpa": { min: 10, goal: "Autoscale a Deployment on CPU, and understand why the HPA scales the way it does.", sections: [
    ["What the HPA does", "A **HorizontalPodAutoscaler** checks a metric every 15 seconds and sets the Deployment's replica count. For CPU it uses **utilisation as a percentage of the request**: a pod using 300m with a 200m request is at 150%.\n\nThe maths: `desired = ceil(current × currentUtilisation / target)`, clamped between `minReplicas` and `maxReplicas`."],
    ["What it needs", "- **metrics-server**, so the cluster can read pod CPU (`kubectl top` works)\n- **CPU requests** on the containers: without one there's nothing to compute a percentage from, and `kubectl get hpa` shows `<unknown>` with \"missing request for cpu\" in `kubectl describe hpa`\n- Enough room in the cluster for the new pods (or a cluster autoscaler adding nodes)"],
    ["Scaling out and in", "Scale-out is fast: it reacts within a minute. Scale-in waits for a **5-minute stabilisation window** and uses the highest recommendation seen in it, so a brief quiet moment doesn't remove pods just before the next spike (\"flapping\"). Both behaviours can be tuned under `spec.behavior`."],
    ["In the real world", "Load-test before the big day: a simple loop (`while true; do wget ...; done` in a busybox pod) or a proper tool like k6 or hey. Watch `kubectl get hpa -w` and `kubectl top pods`. Set `minReplicas` for availability (at least 2) and `maxReplicas` to protect the database and the bill. Other autoscalers: KEDA scales on queue length and events; the Vertical Pod Autoscaler suggests better requests; the Cluster Autoscaler or Karpenter adds nodes."]
  ], cmds: [["kubectl autoscale deployment X --cpu-percent=50 --min=2 --max=8", "create an HPA"], ["kubectl get hpa · kubectl describe hpa X", "targets, events"], ["kubectl set resources deployment X --requests=cpu=200m", "add a CPU request"], ["kubectl run load-generator --image=busybox -- /bin/sh -c \"while ...\"", "generate load"], ["kubectl top pods", "usage per pod"]] },
  "s8-storage": { min: 10, goal: "Keep data across pod restarts with PersistentVolumeClaims and StatefulSets.", sections: [
    ["Pods are disposable", "A container's filesystem lives and dies with the container. Deployments replace pods all the time: rolling updates, node drains, crashes, scaling. Anything written inside the pod is lost. For data that must survive you need a **volume** that lives outside the pod."],
    ["PV, PVC and StorageClass", "- A **PersistentVolumeClaim** (PVC) is a request: \"I need 1Gi, ReadWriteOnce\"\n- A **StorageClass** says how to create volumes (a cloud disk, a local path…); with dynamic provisioning a **PersistentVolume** (PV) is created and **bound** to the claim\n- The pod mounts the claim at a path (`/data`)\n\n`kubectl get pvc` shows `Pending` until it's bound. kind's default class waits for the first pod to use the claim (WaitForFirstConsumer)."],
    ["StatefulSets", "A **StatefulSet** is like a Deployment for stateful apps:\n\n- Pods get **stable names**: `carts-0`, `carts-1`, recreated with the same name\n- `volumeClaimTemplates` give **each pod its own PVC** (`data-carts-0`), reattached when the pod comes back\n- Pods start and stop **in order**, and a headless Service gives each a DNS name (`carts-0.carts`)\n\nDeleting a StatefulSet does **not** delete its PVCs: data is kept until you remove the claims on purpose."],
    ["In the real world", "Running databases on Kubernetes is possible, but you own backups, upgrades and failover: many teams use a managed database instead and keep Kubernetes for stateless apps. If you do run state in the cluster, use an operator (for Postgres: CloudNativePG, Zalando…), test restores, and know your StorageClass's reclaim policy (`Delete` removes the disk when the PVC goes)."]
  ], cmds: [["kubectl get pvc,pv · kubectl get sc", "claims, volumes, storage classes"], ["kind: StatefulSet + volumeClaimTemplates", "a volume per pod"], ["volumeMounts: name / mountPath", "where the volume appears"], ["kubectl delete pod carts-0", "comes back as carts-0, same data"], ["kubectl describe pvc NAME", "why it's Pending"]] }
});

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
