/* ===================== Academy simulator: cloud (AWS), Terraform, Ansible =====================
   A small, honest AWS: EC2 instances are real simulated hosts you can SSH into, security groups are
   enforced on every connection, ALBs health-check their targets, IAM policies are evaluated for every
   aws call. Terraform plans and applies your HCL against it; Ansible configures the machines over SSH. */
const AWS = Sim.aws = {};
const ACCOUNT = "123456789012", REGION = "eu-central-1";
AWS.ensure = w => {
  if (w.aws) return w.aws;
  const a = w.aws = { account: ACCOUNT, region: REGION, vpcs: {}, subnets: {}, igws: {}, rts: {}, sgs: {}, instances: {}, keypairs: {}, lbs: {}, tgs: {}, listeners: {}, attachments: {}, buckets: {}, tables: {}, iam: { users: {}, roles: {}, policies: {}, oidc: {} }, sessions: {}, ipNext: 101, lbNext: 201, privNext: {}, records: {} };
  a.vpcs["vpc-0default"] = { id: "vpc-0default", cidr_block: "172.31.0.0/16", default: true, tags: {} };
  ["a", "b"].forEach((z, i) => (a.subnets["subnet-0default" + z] = { id: "subnet-0default" + z, vpc_id: "vpc-0default", cidr_block: `172.31.${i * 16}.0/20`, availability_zone: REGION + z, map_public_ip_on_launch: true }));
  a.sgs["sg-0default"] = { id: "sg-0default", name: "default", vpc_id: "vpc-0default", ingress: [], egress: [{ from_port: 0, to_port: 0, protocol: "-1", cidr_blocks: ["0.0.0.0/0"] }] };
  for (const [n, doc] of Object.entries(AWS.managed)) a.iam.policies[`arn:aws:iam::aws:policy/${n}`] = { arn: `arn:aws:iam::aws:policy/${n}`, name: n, doc, aws: true };
  a.iam.users["you-admin"] = { name: "you-admin", keys: [], policies: ["arn:aws:iam::aws:policy/AdministratorAccess"], created: -500000 };
  if (!w.dns.zones["sim-aws.example"]) w.dns.zones["sim-aws.example"] = { records: [] };
  return a;
};
AWS.managed = {
  AdministratorAccess: { Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] },
  AmazonS3FullAccess: { Statement: [{ Effect: "Allow", Action: "s3:*", Resource: "*" }] },
  AmazonS3ReadOnlyAccess: { Statement: [{ Effect: "Allow", Action: ["s3:Get*", "s3:List*"], Resource: "*" }] },
  AmazonEC2ReadOnlyAccess: { Statement: [{ Effect: "Allow", Action: "ec2:Describe*", Resource: "*" }] }
};
AWS.id = (w, p) => `${p}-0${Sim.hex(w, 16)}`;
AWS.arn = (svc, res) => `arn:aws:${svc}:${svc === "iam" || svc === "s3" ? "" : REGION}:${svc === "s3" ? "" : ACCOUNT}:${res}`;
AWS.amis = { "ami-0ubuntu2404": { name: "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-20241119" }, "ami-0catshop": { name: "catshop-node22-2026-12-01", catshop: true } };
// policy evaluation: explicit Deny > Allow > implicit deny
AWS.match = (pat, v) => new RegExp("^" + String(pat).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i").test(v);
AWS.allowed = (w, principal, action, resource) => {
  const a = AWS.ensure(w); let docs = [];
  if (principal.type === "user") { const u = a.iam.users[principal.name]; if (!u) return false; docs = u.policies.map(arn => a.iam.policies[arn] && a.iam.policies[arn].doc).filter(Boolean); }
  if (principal.type === "role") { const r = a.iam.roles[principal.name]; if (!r) return false; docs = r.policies.map(arn => a.iam.policies[arn] && a.iam.policies[arn].doc).filter(Boolean); }
  let allow = false;
  for (const d of docs) for (const s of [].concat(d.Statement || [])) {
    const acts = [].concat(s.Action || []), ress = [].concat(s.Resource || []);
    if (!acts.some(p => AWS.match(p, action)) || !ress.some(p => AWS.match(p, resource))) continue;
    if (s.Effect === "Deny") return false; if (s.Effect === "Allow") allow = true;
  }
  return allow;
};
// who is calling? env credentials (CI) or the laptop's admin profile
AWS.whoami = (w, x) => {
  const a = AWS.ensure(w), env = x.f.env;
  if (env.AWS_SESSION_TOKEN && a.sessions[env.AWS_SESSION_TOKEN]) { const s = a.sessions[env.AWS_SESSION_TOKEN]; return { type: "role", name: s.role, arn: `arn:aws:sts::${ACCOUNT}:assumed-role/${s.role}/${s.session}` }; }
  if (env.AWS_ACCESS_KEY_ID) { for (const u of Object.values(a.iam.users)) { const k = u.keys.find(k => k.id === env.AWS_ACCESS_KEY_ID); if (k) { if (k.status !== "Active") return { err: "InvalidClientTokenId", msg: "The security token included in the request is invalid." }; if (env.AWS_SECRET_ACCESS_KEY !== k.secret) return { err: "SignatureDoesNotMatch", msg: "The request signature we calculated does not match the signature you provided." }; k.lastUsed = w.tick; return { type: "user", name: u.name, arn: `arn:aws:iam::${ACCOUNT}:user/${u.name}` }; } } return { err: "InvalidClientTokenId", msg: "The security token included in the request is invalid." }; }
  if (x.h.kind === "laptop") return { type: "user", name: "you-admin", arn: `arn:aws:iam::${ACCOUNT}:user/you-admin` };
  return { err: "NoCredentials", msg: "Unable to locate credentials. You can configure credentials by running \"aws configure\"." };
};
AWS.authz = (w, x, action, resource, op) => {
  const me = AWS.whoami(w, x); if (me.err) Sim.die(253, me.err === "NoCredentials" ? me.msg : `\nAn error occurred (${me.err}) when calling the ${op} operation: ${me.msg}`);
  if (!AWS.allowed(w, me, action, resource)) Sim.die(254, `\nAn error occurred (AccessDenied) when calling the ${op} operation: User: ${me.arn} is not authorized to perform: ${action} on resource: ${resource} because no identity-based policy allows the ${action} action`);
  return me;
};
// EC2 instances are real hosts in the world
AWS.allocPriv = (w, subnet) => { const a = w.aws; const base = subnet.cidr_block.split("/")[0].split(".").slice(0, 3).join("."); a.privNext[subnet.id] = (a.privNext[subnet.id] || 10) + 1; return `${base}.${a.privNext[subnet.id]}`; };
AWS.launch = (w, cfg) => {
  const a = AWS.ensure(w); const id = AWS.id(w, "i");
  const subnet = a.subnets[cfg.subnet_id] || a.subnets["subnet-0defaulta"];
  const pub = cfg.associate_public_ip_address !== false && subnet.map_public_ip_on_launch !== false;
  const ip = pub ? `198.51.100.${a.ipNext++}` : null, priv = AWS.allocPriv(w, subnet);
  let name = (cfg.tags && cfg.tags.Name) || id; if (w.hosts[name]) name = name + "-" + id.slice(-4);
  const h = Sim.mkHost(w, name, { ip, priv, provider: "aws", label: `${name} (EC2)`, memMb: 1024 });
  h.vnet = subnet.vpc_id; h.awsId = id;
  Sim.addUser(w, h, "ubuntu", { groups: ["sudo", "adm"] });
  Sim.sshd.install(w, h); FS.write(h, "/etc/ssh/sshd_config.d/50-cloud-init.conf", "PasswordAuthentication no\n"); Sim.reloaders.ssh(w, h);
  E.pkg(w, h, "curl");
  const kp = cfg.key_name && a.keypairs[cfg.key_name]; if (kp) Sim.ensure.authorize(w, h, "ubuntu", kp.public_key);
  const ami = AWS.amis[cfg.ami]; if (ami && ami.catshop) { E.catshopUnit(w, h, { version: cfg.app_version || "ami-2026-12-01" }); }
  const inst = a.instances[id] = { id, host: name, ami: cfg.ami, instance_type: cfg.instance_type || "t3.micro", subnet_id: subnet.id, vpc_security_group_ids: (cfg.vpc_security_group_ids && cfg.vpc_security_group_ids.length ? cfg.vpc_security_group_ids : ["sg-0default"]), key_name: cfg.key_name || null, tags: cfg.tags || {}, public_ip: ip, private_ip: priv, state: "running", user_data: cfg.user_data || null, launched: w.tick };
  if (cfg.user_data) { const x = Sim.ctx(w, { host: name, user: "root", cwd: "/root", env: { HOME: "/root", PATH: "/usr/sbin:/usr/bin:/sbin:/bin" } }); for (const line of String(cfg.user_data).split("\n")) { if (!line.trim() || line.startsWith("#")) continue; try { Sim.runList(x, Sim.parseLine(line)); } catch (e) {} w.pending = null; } FS.write(h, "/var/log/cloud-init-output.log", Sim.strip(Sim.joinOut([...x.outBuf, ...x.errBuf])) + "\nCloud-init v. 24.3 finished\n"); }
  return inst;
};
AWS.terminate = (w, id) => { const a = w.aws, i = a.instances[id]; if (!i) return; i.state = "terminated"; w.flags.terminatedAt = w.tick; const h = w.hosts[i.host]; if (h) { h.up = false; delete w.hosts[i.host]; } delete a.instances[id]; for (const [k, at] of Object.entries(a.attachments)) if (at.target_id === id) at.dead = true; };
AWS.instHost = (w, id) => { const i = w.aws && w.aws.instances[id]; return i && w.hosts[i.host]; };
// security groups are enforced for every connection to an EC2 host
Net.sg.push((w, dest, port, src, from) => {
  if (!dest || dest.provider !== "aws" || !w.aws) return true;
  const inst = Object.values(w.aws.instances).find(i => i.host === dest.name); if (!inst) return true;
  const fromSgs = from ? (from.sgs || (from.provider === "aws" ? (Object.values(w.aws.instances).find(i => i.host === from.name) || {}).vpc_security_group_ids || [] : [])) : [];
  for (const sid of inst.vpc_security_group_ids) {
    const sg = w.aws.sgs[sid]; if (!sg) continue;
    for (const r of sg.ingress) {
      const proto = String(r.protocol); const icmp = port === "icmp";
      if (icmp ? !(proto === "icmp" || proto === "-1") : !(proto === "-1" || proto === "tcp" || proto === "6") || (!icmp && proto !== "-1" && !(port >= Number(r.from_port) && port <= Number(r.to_port)))) continue;
      if ((r.cidr_blocks || []).some(c => Net.inCidr(src, c))) return true;
      if ((r.security_groups || []).some(g => fromSgs.includes(g)) || (r.self && fromSgs.includes(sid))) return true;
    }
  }
  return false;
});
// Application Load Balancers
Net.finders.push((w, ip) => { if (!w.aws) return null; const lb = Object.values(w.aws.lbs).find(l => l.ip === ip); return lb ? { kind: "lb", id: "lb:" + lb.name, lb } : null; });
Net.handlers.lb = (w, node, req) => {
  const lb = node.lb, a = w.aws;
  const ls = Object.values(a.listeners).find(l => l.load_balancer_arn === lb.arn && Number(l.port) === req.port);
  if (!ls) return { err: `curl: (7) Failed to connect to ${req.host} port ${req.port} after 0 ms: Couldn't connect to server`, code: 7 };
  const tg = Object.values(a.tgs).find(t => t.arn === ls.target_group_arn); if (!tg) return resp(503, "<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>", "text/html", { Server: "awselb/2.0" });
  const targets = Object.values(a.attachments).filter(t => t.target_group_arn === tg.arn);
  if (!targets.length) return resp(503, "<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>", "text/html", { Server: "awselb/2.0" });
  let pool = targets.filter(t => t.health === "healthy"); if (!pool.length) pool = targets; // all unhealthy: ALB "fails open"
  tg.rr = ((tg.rr ?? -1) + 1) % pool.length; const t = pool[tg.rr];
  const host = AWS.instHost(w, t.target_id), lbHost = AWS.lbHost(w, lb);
  if (!host) return resp(502, "<html><body><h1>502 Bad Gateway</h1></body></html>", "text/html", { Server: "awselb/2.0" });
  const r = Net.forward(w, lbHost, `http://${host.priv}:${t.port || tg.port}${req.path}`, req, { host: req.host });
  if (!r.ok) return resp(r.timeout ? 504 : 502, `<html><body><h1>${r.timeout ? "504 Gateway Time-out" : "502 Bad Gateway"}</h1></body></html>`, "text/html", { Server: "awselb/2.0" });
  return { ...r, headers: { ...r.headers, Server: "awselb/2.0" } };
};
AWS.lbHost = (w, lb) => ({ name: lb.name, kind: "lb", ip: lb.ip, priv: lb.priv, vnet: lb.vpc_id, procs: [], fs: {}, users: {}, sgs: lb.security_groups || [] });
Sim.tickers.push({ name: "alb-health", run(w) {
  if (!w.aws || w.tick % 5) return;
  for (const tg of Object.values(w.aws.tgs)) {
    const hc = tg.health_check || {}; const lb = Object.values(w.aws.lbs).find(l => Object.values(w.aws.listeners).some(s => s.load_balancer_arn === l.arn && s.target_group_arn === tg.arn)); if (!lb) continue;
    for (const t of Object.values(w.aws.attachments).filter(t => t.target_group_arn === tg.arn)) {
      const host = AWS.instHost(w, t.target_id);
      const r = host ? Net.request(w, AWS.lbHost(w, lb), `http://${host.priv}:${hc.port && hc.port !== "traffic-port" ? hc.port : t.port || tg.port}${hc.path || "/"}`, { inner: true }) : { ok: false };
      const ok = r.ok && String(r.status).match(new RegExp("^(" + String(hc.matcher || "200").replace(/,/g, "|").replace(/-/g, "|") + ")$"));
      t.streak = (t.ok === !!ok ? (t.streak || 0) + 1 : 1); t.ok = !!ok;
      if (ok && t.streak >= Number(hc.healthy_threshold || 2)) t.health = "healthy";
      if (!ok && t.streak >= Number(hc.unhealthy_threshold || 2)) { if (t.health !== "unhealthy") { t.unhealthyAt = w.tick; w.flags.lbUnhealthyAt = w.tick; } t.health = "unhealthy"; t.reason = !host ? "Target.InvalidState" : r.timeout ? "Target.Timeout" : "Target.FailedHealthChecks"; }
      if (!t.health) t.health = "initial";
      if (t.dead && t.health === "unhealthy" && w.tick - t.unhealthyAt > 15) delete w.aws.attachments[t.id];
    }
  }
} });

/* ---------- Terraform ---------- */
const TF = Sim.tf = {};
const UNK = { unknown: true }; const isUnk = v => v && typeof v === "object" && v.unknown === true; const deepUnk = v => !!v && typeof v === "object" && (isUnk(v) || Object.values(v).some(deepUnk));
TF.schemas = {
  aws_instance: { req: ["ami", "instance_type"], opt: ["key_name", "vpc_security_group_ids", "subnet_id", "user_data", "tags", "associate_public_ip_address", "iam_instance_profile"], computed: ["id", "arn", "public_ip", "private_ip", "public_dns"], replace: ["ami", "user_data", "subnet_id", "key_name"] },
  aws_security_group: { opt: ["name", "description", "vpc_id", "tags"], blocks: ["ingress", "egress"], computed: ["id", "arn"], replace: ["name", "vpc_id"] },
  aws_vpc: { req: ["cidr_block"], opt: ["enable_dns_hostnames", "enable_dns_support", "tags"], computed: ["id", "arn"], replace: ["cidr_block"] },
  aws_subnet: { req: ["vpc_id", "cidr_block"], opt: ["availability_zone", "map_public_ip_on_launch", "tags"], computed: ["id", "arn"], replace: ["vpc_id", "cidr_block", "availability_zone"] },
  aws_internet_gateway: { opt: ["vpc_id", "tags"], computed: ["id", "arn"] },
  aws_route_table: { opt: ["vpc_id", "tags"], blocks: ["route"], computed: ["id", "arn"] },
  aws_route_table_association: { req: ["route_table_id"], opt: ["subnet_id"], computed: ["id"], replace: ["subnet_id", "route_table_id"] },
  aws_key_pair: { req: ["public_key"], opt: ["key_name", "tags"], computed: ["id", "arn", "fingerprint"], replace: ["public_key", "key_name"] },
  aws_lb: { opt: ["name", "internal", "load_balancer_type", "security_groups", "subnets", "tags"], computed: ["id", "arn", "dns_name"], replace: ["name", "internal"] },
  aws_lb_target_group: { opt: ["name", "port", "protocol", "vpc_id", "target_type", "tags"], blocks: ["health_check"], computed: ["id", "arn"], replace: ["name", "port", "protocol", "vpc_id"] },
  aws_lb_listener: { req: ["load_balancer_arn", "port"], opt: ["protocol"], blocks: ["default_action"], computed: ["id", "arn"] },
  aws_lb_target_group_attachment: { req: ["target_group_arn", "target_id"], opt: ["port"], computed: ["id"], replace: ["target_group_arn", "target_id", "port"] },
  aws_s3_bucket: { req: ["bucket"], opt: ["tags", "force_destroy"], computed: ["id", "arn"], replace: ["bucket"] },
  aws_s3_bucket_versioning: { req: ["bucket"], blocks: ["versioning_configuration"], computed: ["id"] },
  aws_dynamodb_table: { req: ["name", "hash_key"], opt: ["billing_mode", "tags"], blocks: ["attribute"], computed: ["id", "arn"], replace: ["name", "hash_key"] },
  aws_iam_role: { req: ["assume_role_policy"], opt: ["name", "tags"], computed: ["id", "arn"], replace: ["name"] },
  aws_iam_policy: { req: ["policy"], opt: ["name", "description"], computed: ["id", "arn"], replace: ["name"] },
  aws_iam_role_policy_attachment: { req: ["role", "policy_arn"], computed: ["id"], replace: ["role", "policy_arn"] },
  aws_iam_openid_connect_provider: { req: ["url"], opt: ["client_id_list", "thumbprint_list"], computed: ["id", "arn"], replace: ["url"] },
  simdns_record: { req: ["zone", "name", "type", "value"], opt: ["ttl"], computed: ["id"], replace: ["zone", "name", "type"] }
};
TF.dataSources = {
  aws_ami: (w, c) => ({ id: /catshop/.test(JSON.stringify(c)) ? "ami-0catshop" : "ami-0ubuntu2404", name: /catshop/.test(JSON.stringify(c)) ? AWS.amis["ami-0catshop"].name : AWS.amis["ami-0ubuntu2404"].name }),
  aws_vpc: (w, c) => ({ id: "vpc-0default", cidr_block: "172.31.0.0/16" }),
  aws_subnets: (w, c) => ({ ids: Object.values(w.aws.subnets).filter(s => s.vpc_id === "vpc-0default").map(s => s.id) }),
  aws_availability_zones: () => ({ names: [REGION + "a", REGION + "b", REGION + "c"] }),
  aws_caller_identity: () => ({ account_id: ACCOUNT, arn: `arn:aws:iam::${ACCOUNT}:user/you-admin` })
};
TF.providers = { aws: "hashicorp/aws", simdns: "simdns/simdns", random: "hashicorp/random" };
TF.load = (x, dir) => {
  const h = x.h; const files = FS.ls(h, dir).filter(n => n.endsWith(".tf"));
  if (!files.length) return { err: "\x1b[31m╷\n│ Error: No configuration files\n│\n│ Apply requires configuration to be present. Planning without a configuration would mark everything for destruction, which is normally not what is desired.\n╵\x1b[0m" };
  const cfg = { resources: [], data: [], vars: {}, outputs: {}, locals: {}, providers: {}, backend: null, required: {}, files };
  for (const f of files) {
    const r = Parse.hcl(FS.read(h, dir + "/" + f), f); if (!r.ok) return { err: `\x1b[31m╷\n│ ${r.error.replace(/\n/g, "\n│ ")}\n╵\x1b[0m` };
    for (const b of r.value) {
      if (b.attr) return { err: `\x1b[31m╷\n│ Error: Unsupported argument\n│\n│   on ${f} line ${b.line}:\n│ An argument named "${b.attr}" is not expected here.\n╵\x1b[0m` };
      const attrs = Object.fromEntries(b.body.filter(i => i.attr).map(i => [i.attr, i.v]));
      const blocks = {}; b.body.filter(i => i.block).forEach(i => (blocks[i.block] = blocks[i.block] || []).push(i));
      if (b.block === "terraform") { const be = (blocks.backend || [])[0]; if (be) cfg.backend = { type: be.labels[0], cfg: Object.fromEntries(be.body.filter(i => i.attr).map(i => [i.attr, i.v])) }; const rp = (blocks.required_providers || [])[0]; if (rp) rp.body.filter(i => i.attr).forEach(i => (cfg.required[i.attr] = i.v)); }
      else if (b.block === "provider") cfg.providers[b.labels[0]] = attrs;
      else if (b.block === "variable") cfg.vars[b.labels[0]] = { ...attrs, line: b.line, file: f };
      else if (b.block === "output") cfg.outputs[b.labels[0]] = { ...attrs, line: b.line };
      else if (b.block === "locals") Object.assign(cfg.locals, attrs);
      else if (b.block === "resource") cfg.resources.push({ type: b.labels[0], name: b.labels[1], attrs, blocks, line: b.line, file: f, body: b.body });
      else if (b.block === "data") cfg.data.push({ type: b.labels[0], name: b.labels[1], attrs, line: b.line, file: f });
      else if (b.block === "module") return { err: `\x1b[31m╷\n│ Error: [sim] modules aren't simulated here: put the resources in this folder instead.\n╵\x1b[0m` };
      else return { err: `\x1b[31m╷\n│ Error: Unsupported block type\n│\n│   on ${f} line ${b.line}:\n│ Blocks of type "${b.block}" are not expected here.\n╵\x1b[0m` };
    }
  }
  return { cfg };
};
TF.validate = (cfg) => {
  const errs = [];
  for (const r of cfg.resources) {
    const sc = TF.schemas[r.type];
    if (!sc) { errs.push(`Error: Invalid resource type\n\n  on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}":\n\nThe provider ${TF.providers[r.type.split("_")[0]] || "hashicorp/" + r.type.split("_")[0]} does not support resource type "${r.type}".`); continue; }
    for (const k of sc.req || []) if (!(k in r.attrs) && !(r.blocks[k])) errs.push(`Error: Missing required argument\n\n  on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}":\n\nThe argument "${k}" is required, but no definition was found.`);
    for (const k of Object.keys(r.attrs)) if (!["count", "for_each", "depends_on", "lifecycle", ...(sc.req || []), ...(sc.opt || [])].includes(k)) errs.push(`Error: Unsupported argument\n\n  on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}":\n\nAn argument named "${k}" is not expected here.`);
    for (const k of Object.keys(r.blocks)) if (!(sc.blocks || []).includes(k) && k !== "lifecycle") errs.push(`Error: Unsupported block type\n\n  on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}":\n\nBlocks of type "${k}" are not expected here.`);
  }
  const refs = []; const walk = v => { if (!v || typeof v !== "object") return; if (v.ref) refs.push(v.ref); Object.values(v).forEach(walk); };
  cfg.resources.forEach(r => walk(r.attrs)); Object.values(cfg.outputs).forEach(o => walk(o.value)); walk(cfg.locals);
  for (const ref of refs) {
    const p = ref.split(/[.[]/);
    if (p[0] === "var" && !cfg.vars[p[1]]) errs.push(`Error: Reference to undeclared input variable\n\nAn input variable with the name "${p[1]}" has not been declared. This variable can be declared with a variable "${p[1]}" {} block.`);
    else if (p[0] === "local" && !(p[1] in cfg.locals)) errs.push(`Error: Reference to undeclared local value\n\nA local value with the name "${p[1]}" has not been declared.`);
    else if (TF.schemas[p[0]] && !cfg.resources.some(r => r.type === p[0] && r.name === p[1])) errs.push(`Error: Reference to undeclared resource\n\nA managed resource "${p[0]}" "${p[1]}" has not been declared in the root module.`);
  }
  return [...new Set(errs)];
};
TF.fn = {
  file: (x, dir, [p]) => { const path = String(p).startsWith("~") ? String(p).replace(/^~/, x.f.env.HOME || "/home/dev") : Sim.norm(String(p).startsWith("/") ? p : dir + "/" + p); const t = FS.read(x.h, path); if (t == null) throw new Error(`Invalid value for "path" parameter: no file exists at "${p}"; this function works only with files that are distributed as part of the configuration source code`); return t; },
  length: (x, d, [v]) => Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : String(v).length,
  join: (x, d, [sep, l]) => l.join(sep), concat: (x, d, ls) => [].concat(...ls), element: (x, d, [l, i]) => l[i % l.length], tolist: (x, d, [l]) => l, toset: (x, d, [l]) => [...new Set(l)], lookup: (x, d, [m, k, def]) => m[k] ?? def,
  format: (x, d, [f, ...a]) => { let i = 0; return String(f).replace(/%[sdv]/g, () => a[i++]); }, upper: (x, d, [s]) => String(s).toUpperCase(), lower: (x, d, [s]) => String(s).toLowerCase(),
  jsonencode: (x, d, [v]) => JSON.stringify(v), base64encode: (x, d, [s]) => btoa(s), range: (x, d, [n]) => Array.from({ length: n }, (_, i) => i),
  cidrsubnet: (x, d, [pre, nb, num]) => { const [base, bits] = pre.split("/"); const b = Number(bits) + Number(nb); const n = base.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0; const v = (n + (Number(num) << (32 - b))) >>> 0; return [24, 16, 8, 0].map(s => (v >>> s) & 255).join(".") + "/" + b; },
  templatefile: (x, dir, [p, vars]) => TF.fn.file(x, dir, [p]).replace(/\$\{\s*(\w+)\s*\}/g, (m, k) => vars[k] ?? m)
};
// evaluate an expression node; ctx resolves references
TF.eval = (v, ctx) => {
  if (v == null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(e => TF.eval(e, ctx));
  if (v.tpl) { const parts = v.tpl.map(p => typeof p === "string" ? p : TF.eval(p, ctx)); return parts.some(isUnk) ? UNK : parts.map(p => (p && typeof p === "object" ? JSON.stringify(p) : p)).join(""); }
  if (v.ref) return ctx.ref(v.ref);
  if (v.fn) { const args = v.args.map(a => TF.eval(a, ctx)); if (args.some(isUnk) || (/^(join|format|jsonencode|yamlencode|toset|sort|distinct|contains|templatefile|base64encode)$/.test(v.fn) && args.some(deepUnk))) return UNK; const f = TF.fn[v.fn]; if (!f) throw new Error(`Call to unknown function: There is no function named "${v.fn}".`); return f(ctx.x, ctx.dir, args); }
  if (v.op) { const l = TF.eval(v.l, ctx), r = TF.eval(v.r, ctx); if (isUnk(l) || isUnk(r)) return UNK; switch (v.op) { case "+": return l + r; case "-": return l - r; case "*": return l * r; case "/": return l / r; case "%": return l % r; case "==": return l === r; case "!=": return l !== r; case ">": return l > r; case "<": return l < r; case ">=": return l >= r; case "<=": return l <= r; case "&&": return l && r; case "||": return l || r; } }
  if (v.cond) { const c = TF.eval(v.cond, ctx); return isUnk(c) ? UNK : TF.eval(c ? v.a : v.b, ctx); }
  const o = {}; for (const [k, e] of Object.entries(v)) o[k] = TF.eval(e, ctx); return o;
};
TF.varValues = (x, dir, cfg, cli) => {
  const vals = {};
  const fromFile = t => { const r = Parse.hcl(t, "terraform.tfvars"); if (r.ok) r.value.filter(i => i.attr).forEach(i => (vals[i.attr] = TF.eval(i.v, { ref: () => UNK }))); };
  for (const [k, v] of Object.entries(cfg.vars)) if ("default" in v) vals[k] = TF.eval(v.default, { ref: () => UNK });
  for (const [k, v] of Object.entries(x.f.env)) if (k.startsWith("TF_VAR_")) vals[k.slice(7)] = v;
  const tv = FS.read(x.h, dir + "/terraform.tfvars"); if (tv) fromFile(tv);
  FS.ls(x.h, dir).filter(n => n.endsWith(".auto.tfvars")).forEach(n => fromFile(FS.read(x.h, dir + "/" + n)));
  for (const f of cli.varFiles) { const t = FS.read(x.h, Sim.resolvePath(x.f, f)); if (t == null) return { err: `Error: Failed to read variables file\n\nGiven variables file ${f} does not exist.` }; fromFile(t); }
  Object.assign(vals, cli.vars);
  for (const [k, v] of Object.entries(cfg.vars)) { if (!(k in vals)) return { err: `\x1b[31m╷\n│ Error: No value for required variable\n│\n│   on ${v.file} line ${v.line}:\n│   ${v.line}: variable "${k}" {\n│\n│ The root module input variable "${k}" is not set, and has no default value. Use a -var or -var-file command line argument to provide a value for this variable.\n╵\x1b[0m` }; const ty = v.type && v.type.ref; if (ty === "number" && typeof vals[k] === "string" && /^\d+$/.test(vals[k])) vals[k] = Number(vals[k]); }
  return { vals };
};
// state lives in terraform.tfstate, or in S3 when a backend is configured
TF.stateRead = (w, x, dir) => {
  const be = TF.backendOf(x, dir);
  if (be && be.type === "s3") { const b = AWS.ensure(w).buckets[be.cfg.bucket]; const t = b && b.objects[be.cfg.key]; return t ? JSON.parse(t) : TF.emptyState(w); }
  const t = FS.read(x.h, dir + "/terraform.tfstate"); return t ? JSON.parse(t) : TF.emptyState(w);
};
TF.stateWrite = (w, x, dir, st) => {
  st.serial++; const be = TF.backendOf(x, dir); const text = JSON.stringify(st, null, 2);
  if (be && be.type === "s3") { const b = AWS.ensure(w).buckets[be.cfg.bucket]; b.objects[be.cfg.key] = text; if (b.versioning) (b.versions = b.versions || []).push({ key: be.cfg.key, serial: st.serial }); return; }
  if (FS.read(x.h, dir + "/terraform.tfstate")) FS.write(x.h, dir + "/terraform.tfstate.backup", FS.read(x.h, dir + "/terraform.tfstate"), { o: x.user });
  FS.write(x.h, dir + "/terraform.tfstate", text, { o: x.user });
};
TF.emptyState = w => ({ version: 4, terraform_version: "1.9.8", serial: 0, lineage: Sim.hex(w, 8) + "-" + Sim.hex(w, 4), outputs: {}, resources: [] });
TF.backendOf = (x, dir) => { const t = FS.read(x.h, dir + "/.terraform/terraform.tfstate"); return t ? JSON.parse(t).backend : null; };
TF.addr = (r, key) => `${r.type}.${r.name}${key === null || key === undefined ? "" : typeof key === "number" ? `[${key}]` : `["${key}"]`}`;
TF.instances = (st, type, name) => { const r = st.resources.find(z => z.mode === "managed" && z.type === type && z.name === name); return r ? r.instances : []; };
// read the real world (refresh): drift shows up here
TF.read = (w, type, a) => {
  const A = AWS.ensure(w);
  switch (type) {
    case "aws_instance": { const i = A.instances[a.id]; return i ? { ...a, instance_type: i.instance_type, public_ip: i.public_ip, private_ip: i.private_ip, tags: i.tags, vpc_security_group_ids: i.vpc_security_group_ids } : null; }
    case "aws_security_group": { const g = A.sgs[a.id]; return g ? { ...a, ingress: g.ingress.map(r => ({ ...r })), egress: g.egress.map(r => ({ ...r })) } : null; }
    case "aws_s3_bucket": return A.buckets[a.bucket] ? a : null;
    case "aws_lb": return A.lbs[a.id] ? a : null;
    case "aws_lb_target_group_attachment": { const at = A.attachments[a.id]; return at && !at.dead ? a : null; }
    case "aws_key_pair": return A.keypairs[a.key_name] ? a : null;
    case "simdns_record": { const z = w.dns.zones[a.zone]; return z && z.records.some(r => r.name === a.name && r.type === a.type) ? { ...a, value: z.records.find(r => r.name === a.name && r.type === a.type).value } : null; }
    default: return a;
  }
};
TF.blockVals = (blocks, ctx) => Object.fromEntries(Object.entries(blocks || {}).filter(([k]) => k !== "lifecycle").map(([k, list]) => [k, list.map(b => { const o = {}; for (const i of b.body) { if (i.attr) o[i.attr] = TF.eval(i.v, ctx); else (o[i.block] = o[i.block] || []).push(Object.fromEntries(i.body.filter(z => z.attr).map(z => [z.attr, TF.eval(z.v, ctx)]))); } return o; })]));
// create/update/delete for real
TF.create = (w, type, c, key) => {
  const A = AWS.ensure(w);
  switch (type) {
    case "aws_instance": { const sgs = c.vpc_security_group_ids || []; for (const s of sgs) if (!A.sgs[s]) throw new Error(`creating EC2 Instance: InvalidGroup.NotFound: The security group '${s}' does not exist`); if (c.key_name && !A.keypairs[c.key_name]) throw new Error(`creating EC2 Instance: InvalidKeyPair.NotFound: The key pair '${c.key_name}' does not exist`); if (!AWS.amis[c.ami]) throw new Error(`creating EC2 Instance: InvalidAMIID.NotFound: The image id '[${c.ami}]' does not exist`); const i = AWS.launch(w, { ...c, app_version: c.tags && c.tags.Version }); return { ...c, id: i.id, arn: AWS.arn("ec2", "instance/" + i.id), public_ip: i.public_ip || "", private_ip: i.private_ip, public_dns: i.public_ip ? `ec2-${i.public_ip.replace(/\./g, "-")}.${REGION}.compute.sim-aws.example` : "", vpc_security_group_ids: i.vpc_security_group_ids }; }
    case "aws_security_group": { const id = AWS.id(w, "sg"); const norm = r => ({ from_port: Number(r.from_port ?? 0), to_port: Number(r.to_port ?? 0), protocol: String(r.protocol ?? "tcp"), cidr_blocks: r.cidr_blocks || [], security_groups: r.security_groups || [], self: !!r.self, description: r.description || "" }); A.sgs[id] = { id, name: c.name || "terraform-" + Sim.hex(w, 8), vpc_id: c.vpc_id || "vpc-0default", ingress: (c.ingress || []).map(norm), egress: (c.egress || []).map(norm) }; return { ...c, id, arn: AWS.arn("ec2", "security-group/" + id), ingress: A.sgs[id].ingress, egress: A.sgs[id].egress }; }
    case "aws_vpc": { const id = AWS.id(w, "vpc"); A.vpcs[id] = { id, cidr_block: c.cidr_block, tags: c.tags || {} }; return { ...c, id, arn: AWS.arn("ec2", "vpc/" + id) }; }
    case "aws_subnet": { const id = AWS.id(w, "subnet"); A.subnets[id] = { id, vpc_id: c.vpc_id, cidr_block: c.cidr_block, availability_zone: c.availability_zone || REGION + "a", map_public_ip_on_launch: !!c.map_public_ip_on_launch }; return { ...c, id, arn: AWS.arn("ec2", "subnet/" + id) }; }
    case "aws_internet_gateway": { const id = AWS.id(w, "igw"); A.igws[id] = { id, vpc_id: c.vpc_id }; return { ...c, id }; }
    case "aws_route_table": { const id = AWS.id(w, "rtb"); A.rts[id] = { id, vpc_id: c.vpc_id, route: c.route || [] }; return { ...c, id }; }
    case "aws_route_table_association": return { ...c, id: AWS.id(w, "rtbassoc") };
    case "aws_key_pair": { const name = c.key_name || "terraform-" + Sim.hex(w, 10); if (A.keypairs[name]) throw new Error(`importing EC2 Key Pair (${name}): InvalidKeyPair.Duplicate: The keypair already exists`); A.keypairs[name] = { key_name: name, public_key: c.public_key }; return { ...c, key_name: name, id: name, fingerprint: Sim.hex(w, 32).replace(/(..)(?!$)/g, "$1:") }; }
    case "aws_lb": { const id = AWS.id(w, "lb"), name = c.name || "tf-lb-" + Sim.hex(w, 8); const dns = `${name}-${Sim.int(w, 100000000, 999999999)}.${REGION}.elb.sim-aws.example`; const ip = `198.51.100.${A.lbNext++}`; A.lbs[id] = { id, name, arn: AWS.arn("elasticloadbalancing", `loadbalancer/app/${name}/${Sim.hex(w, 16)}`), dns_name: dns, ip, priv: `172.31.250.${A.lbNext}`, vpc_id: "vpc-0default", security_groups: c.security_groups || [] }; w.dns.zones["sim-aws.example"].records.push({ name: dns.replace(/\.sim-aws\.example$/, ""), type: "A", ttl: 60, value: ip }); return { ...c, id, arn: A.lbs[id].arn, dns_name: dns }; }
    case "aws_lb_target_group": { const id = AWS.id(w, "tg"), name = c.name || "tf-tg-" + Sim.hex(w, 6); const arn = AWS.arn("elasticloadbalancing", `targetgroup/${name}/${Sim.hex(w, 16)}`); A.tgs[id] = { id, name, arn, port: Number(c.port || 80), protocol: c.protocol || "HTTP", health_check: (c.health_check || [])[0] || {} }; return { ...c, id, arn }; }
    case "aws_lb_listener": { const id = AWS.id(w, "listener"); const act = (c.default_action || [])[0] || {}; A.listeners[id] = { id, load_balancer_arn: c.load_balancer_arn, port: Number(c.port), target_group_arn: act.target_group_arn }; return { ...c, id, arn: AWS.arn("elasticloadbalancing", "listener/" + id) }; }
    case "aws_lb_target_group_attachment": { const id = `${c.target_group_arn.split("/").slice(-2).join("-")}-${c.target_id}`; A.attachments[id] = { id, target_group_arn: c.target_group_arn, target_id: c.target_id, port: Number(c.port || 0) || null, health: "initial" }; return { ...c, id }; }
    case "aws_s3_bucket": { if (A.buckets[c.bucket]) throw new Error(`creating S3 Bucket (${c.bucket}): BucketAlreadyOwnedByYou: Your previous request to create the named bucket succeeded and you already own it.`); A.buckets[c.bucket] = { name: c.bucket, objects: {}, created: w.tick }; return { ...c, id: c.bucket, arn: `arn:aws:s3:::${c.bucket}` }; }
    case "aws_s3_bucket_versioning": { const b = A.buckets[c.bucket]; if (!b) throw new Error(`NoSuchBucket: ${c.bucket}`); b.versioning = true; return { ...c, id: c.bucket }; }
    case "aws_dynamodb_table": { A.tables[c.name] = { name: c.name, hash_key: c.hash_key, items: {} }; return { ...c, id: c.name, arn: AWS.arn("dynamodb", "table/" + c.name) }; }
    case "aws_iam_role": { const name = c.name || "terraform-" + Sim.hex(w, 10); A.iam.roles[name] = { name, trust: JSON.parse(c.assume_role_policy), policies: [] }; return { ...c, name, id: name, arn: `arn:aws:iam::${ACCOUNT}:role/${name}` }; }
    case "aws_iam_policy": { const name = c.name || "terraform-" + Sim.hex(w, 10); const arn = `arn:aws:iam::${ACCOUNT}:policy/${name}`; A.iam.policies[arn] = { arn, name, doc: JSON.parse(c.policy) }; return { ...c, name, id: arn, arn }; }
    case "aws_iam_role_policy_attachment": { const r = A.iam.roles[c.role]; if (!r) throw new Error(`NoSuchEntity: The role with name ${c.role} cannot be found.`); r.policies.push(c.policy_arn); return { ...c, id: c.role + "-" + Sim.hex(w, 6) }; }
    case "aws_iam_openid_connect_provider": { const arn = `arn:aws:iam::${ACCOUNT}:oidc-provider/${c.url.replace(/^https:\/\//, "")}`; A.iam.oidc[arn] = { arn, url: c.url, clients: c.client_id_list || [] }; return { ...c, id: arn, arn }; }
    case "simdns_record": { E.zone(w); const z = w.dns.zones[c.zone]; if (!z) throw new Error(`zone ${c.zone} not found in your SimDNS account`); z.records = z.records.filter(r => !(r.name === c.name && r.type === c.type)); z.records.push({ name: c.name, type: c.type, ttl: Number(c.ttl || 300), value: c.value }); return { ...c, id: `${c.zone}/${c.name}/${c.type}` }; }
  }
  return { ...c, id: Sim.hex(w, 12) };
};
TF.update = (w, type, before, c) => {
  const A = w.aws;
  if (type === "aws_instance") { const i = A.instances[before.id]; if (i) { i.instance_type = c.instance_type; i.tags = c.tags || {}; i.vpc_security_group_ids = c.vpc_security_group_ids || i.vpc_security_group_ids; } return { ...before, ...c }; }
  if (type === "aws_security_group") { const g = A.sgs[before.id]; const norm = r => ({ from_port: Number(r.from_port ?? 0), to_port: Number(r.to_port ?? 0), protocol: String(r.protocol ?? "tcp"), cidr_blocks: r.cidr_blocks || [], security_groups: r.security_groups || [], self: !!r.self, description: r.description || "" }); g.ingress = (c.ingress || []).map(norm); g.egress = (c.egress || []).map(norm); return { ...before, ...c, ingress: g.ingress, egress: g.egress }; }
  if (type === "simdns_record") { const z = w.dns.zones[c.zone]; const r = z.records.find(r => r.name === c.name && r.type === c.type); if (r) { r.value = c.value; r.ttl = Number(c.ttl || 300); } return { ...before, ...c }; }
  if (type === "aws_lb_target_group") { const t = A.tgs[before.id]; if (t) t.health_check = (c.health_check || [])[0] || {}; return { ...before, ...c }; }
  return { ...before, ...c };
};
TF.destroy = (w, type, a) => {
  const A = w.aws;
  switch (type) {
    case "aws_instance": AWS.terminate(w, a.id); break;
    case "aws_security_group": delete A.sgs[a.id]; break;
    case "aws_s3_bucket": { const b = A.buckets[a.bucket]; if (b && Object.keys(b.objects).length && !a.force_destroy) throw new Error(`deleting S3 Bucket (${a.bucket}): BucketNotEmpty: The bucket you tried to delete is not empty`); delete A.buckets[a.bucket]; break; }
    case "aws_key_pair": delete A.keypairs[a.key_name]; break;
    case "aws_lb": { const lb = A.lbs[a.id]; if (lb) { const z = w.dns.zones["sim-aws.example"]; z.records = z.records.filter(r => r.value !== lb.ip); } delete A.lbs[a.id]; break; }
    case "aws_lb_target_group": delete A.tgs[a.id]; break;
    case "aws_lb_listener": delete A.listeners[a.id]; break;
    case "aws_lb_target_group_attachment": delete A.attachments[a.id]; break;
    case "aws_vpc": delete A.vpcs[a.id]; break; case "aws_subnet": delete A.subnets[a.id]; break;
    case "aws_dynamodb_table": delete A.tables[a.name]; break;
    case "aws_iam_role": delete A.iam.roles[a.name]; break; case "aws_iam_policy": delete A.iam.policies[a.arn]; break;
    case "aws_iam_role_policy_attachment": { const r = A.iam.roles[a.role]; if (r) r.policies = r.policies.filter(p => p !== a.policy_arn); break; }
    case "aws_iam_openid_connect_provider": delete A.iam.oidc[a.arn]; break;
    case "simdns_record": { const z = w.dns.zones[a.zone]; if (z) z.records = z.records.filter(r => !(r.name === a.name && r.type === a.type)); break; }
  }
};
// build the plan: desired instances vs state (after refresh)
TF.plan = (w, x, dir, cfg, vals, st, opts = {}) => {
  const res = []; const known = {}; // addr -> attrs (state or planned)
  for (const r of st.resources) if (r.mode === "managed") for (const i of r.instances) { const fresh = opts.noRefresh ? i.attributes : TF.read(w, r.type, i.attributes); known[TF.addr(r, i.index_key)] = { before: i.attributes, now: fresh, type: r.type, name: r.name, key: i.index_key ?? null }; }
  const data = {}; for (const d of cfg.data) { const f = TF.dataSources[d.type]; if (!f) return { err: `Error: Invalid data source\n\nThe provider hashicorp/aws does not support data source "${d.type}".` }; data[`${d.type}.${d.name}`] = f(w, d.attrs); }
  const planned = {}; // "type.name" -> [{key, attrs}]
  const getRes = (type, name) => { const p = planned[`${type}.${name}`]; return p; };
  const refFor = (local) => ref => {
    if (ref === "count.index") return local.count ?? UNK; if (ref === "each.key") return local.each ? local.each.key : UNK; if (ref === "each.value") return local.each ? local.each.value : UNK;
    if (ref === "path.module" || ref === "path.root") return ".";
    const m = ref.match(/^([\w-]+)\.([\w-]+)(?:\[([^\]]+)\])?(?:\.(.+))?$/); if (!m) return UNK;
    let [, a, b, idx, rest] = m;
    if (idx != null && !/^(\d+|\*|"[^"]+")$/.test(idx)) { const iv = refFor(local)(idx); if (isUnk(iv)) return UNK; idx = typeof iv === "number" ? String(iv) : `"${iv}"`; }
    if (a === "var") return vals[b] ?? UNK;
    if (a === "local") return TF.eval(cfg.locals[b], ctxBase);
    if (a === "data") { const [dt, dn, ...more] = [b, ...(idx || rest || "").split(".")]; const d = data[`${b}.${(rest || "").split(".")[0]}`]; const fld = (rest || "").split(".").slice(1).join("."); return d ? (fld ? fld.split(".").reduce((o, k) => (o == null ? UNK : o[k]), d) : d) : UNK; }
    const list = getRes(a, b); if (!list) return UNK;
    const pick = it => (rest ? rest.split(".").reduce((o, k) => (o == null || isUnk(o) ? UNK : o[k] ?? UNK), it.attrs) : it.attrs);
    if (idx === "*") return list.map(pick);
    if (idx != null) { const it = list.find(i => String(i.key) === idx.replace(/"/g, "")); return it ? pick(it) : UNK; }
    return list[0] ? pick(list[0]) : UNK;
  };
  const ctxBase = { x, dir, ref: refFor({}) };
  // order resources by references (simple topological sort)
  const deps = r => { const out = new Set(); const walk = v => { if (!v || typeof v !== "object") return; if (v.ref) { const m = v.ref.match(/^([\w-]+)\.([\w-]+)/); if (m && TF.schemas[m[1]]) out.add(m[1] + "." + m[2]); } Object.values(v).forEach(walk); }; walk(r.attrs); walk(r.body); return [...out]; };
  const order = []; const seen = new Set(); const visit = (r, stack = []) => { const k = r.type + "." + r.name; if (seen.has(k)) return; if (stack.includes(k)) throw new Error(`Cycle: ${[...stack, k].join(" → ")}`); for (const d of deps(r)) { const dr = cfg.resources.find(z => z.type + "." + z.name === d); if (dr) visit(dr, [...stack, k]); } seen.add(k); order.push(r); };
  try { cfg.resources.forEach(r => visit(r)); } catch (e) { return { err: "Error: " + e.message }; }
  for (const r of order) {
    const sc = TF.schemas[r.type] || {};
    let keys = [null];
    if (r.attrs.count) { const n = TF.eval(r.attrs.count, ctxBase); if (isUnk(n)) return { err: `Error: Invalid count argument\n\n  on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}":\n\nThe "count" value depends on resource attributes that cannot be determined until apply.` }; keys = Array.from({ length: Number(n) }, (_, i) => i); }
    if (r.attrs.for_each) { const fe = TF.eval(r.attrs.for_each, ctxBase); keys = Array.isArray(fe) ? fe.map(String) : Object.keys(fe || {}); r._fe = fe; }
    planned[r.type + "." + r.name] = [];
    for (const key of keys) {
      const local = { count: typeof key === "number" ? key : undefined, each: key !== null && typeof key === "string" ? { key, value: Array.isArray(r._fe) ? key : r._fe[key] } : null };
      const ctx = { x, dir, ref: refFor(local) };
      let attrs;
      try { attrs = {}; for (const [k, v] of Object.entries(r.attrs)) if (!["count", "for_each", "depends_on"].includes(k)) attrs[k] = TF.eval(v, ctx); Object.assign(attrs, TF.blockVals(r.blocks, ctx)); }
      catch (e) { return { err: `\x1b[31m╷\n│ Error: ${e.message}\n│\n│   on ${r.file} line ${r.line}, in resource "${r.type}" "${r.name}"\n╵\x1b[0m` }; }
      TF.normalize(r.type, attrs);
      const addr = TF.addr(r, key), cur = known[addr];
      let action = "create", replaceWhy = [];
      if (cur && cur.now) {
        const changed = Object.keys(attrs).filter(k => !isUnk(attrs[k]) && JSON.stringify(attrs[k]) !== JSON.stringify(cur.now[k]) && !(attrs[k] == null && cur.now[k] == null));
        replaceWhy = changed.filter(k => (sc.replace || []).includes(k));
        action = !changed.length ? "noop" : replaceWhy.length ? "replace" : "update";
        if (action === "noop" || action === "update") for (const k of sc.computed || []) if (!(k in attrs)) attrs[k] = cur.now[k];
        if (action === "replace") for (const k of sc.computed || []) attrs[k] = UNK;
        cur.drift = JSON.stringify(cur.before) !== JSON.stringify(cur.now) ? changedKeys(cur.before, cur.now) : null;
      } else { for (const k of sc.computed || []) attrs[k] = UNK; if (cur && !cur.now) cur.deletedOutside = true; }
      planned[r.type + "." + r.name].push({ key, attrs });
      res.push({ addr, type: r.type, name: r.name, key, action, attrs, before: cur && cur.now, replaceWhy, deletedOutside: cur && cur.deletedOutside, drift: cur && cur.drift });
      if (cur) cur.used = true;
    }
  }
  for (const [addr, cur] of Object.entries(known)) if (!cur.used && cur.now) res.push({ addr, type: cur.type, name: cur.name, key: cur.key, action: "delete", before: cur.now, attrs: null });
  const outs = {}; for (const [k, o] of Object.entries(cfg.outputs)) { try { outs[k] = TF.eval(o.value, ctxBase); } catch (e) { outs[k] = UNK; } }
  return { res, outs, data, drift: Object.entries(known).filter(([, c]) => c.drift || c.deletedOutside).map(([a, c]) => ({ addr: a, keys: c.drift, deleted: !!c.deletedOutside })) };
};
TF.normRule = r => ({ from_port: Number(r.from_port ?? 0), to_port: Number(r.to_port ?? 0), protocol: String(r.protocol ?? "tcp"), cidr_blocks: r.cidr_blocks || [], security_groups: r.security_groups || [], self: !!r.self, description: r.description || "" });
TF.normalize = (type, a) => { if (type === "aws_security_group") { if (a.ingress && !isUnk(a.ingress)) a.ingress = a.ingress.some(r => Object.values(r).some(isUnk)) ? a.ingress : a.ingress.map(TF.normRule); if (a.egress && !isUnk(a.egress)) a.egress = a.egress.some(r => Object.values(r).some(isUnk)) ? a.egress : a.egress.map(TF.normRule); if (!a.ingress) a.ingress = []; if (!a.egress) a.egress = []; } if (type === "aws_lb_target_group" && a.health_check) a.health_check = a.health_check.map(h => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, typeof v === "number" ? v : /^\d+$/.test(String(v)) ? Number(v) : v]))); return a; };
const changedKeys = (a, b) => Object.keys({ ...a, ...b }).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
TF.fmtVal = (v, ind = "") => isUnk(v) ? C.dim("(known after apply)") : Array.isArray(v) ? (v.length ? "[\n" + v.map(e => `${ind}    ${TF.fmtVal(e, ind + "    ")},`).join("\n") + `\n${ind}]` : "[]") : v && typeof v === "object" ? (Object.keys(v).length ? "{\n" + Object.entries(v).map(([k, e]) => `${ind}    ${JSON.stringify(k).replace(/^"(\w+)"$/, "$1")} = ${TF.fmtVal(e, ind + "    ")}`).join("\n") + `\n${ind}}` : "{}") : typeof v === "string" ? (v.includes("\n") ? `<<-EOT\n${v.split("\n").map(l => ind + "        " + l).join("\n")}\n${ind}    EOT` : JSON.stringify(v)) : String(v);
TF.printPlan = (x, plan) => {
  const sym = { create: C.green("+"), update: C.yellow("~"), replace: C.red("-") + "/" + C.green("+"), delete: C.red("-") };
  if (plan.drift.length) { x.print(`\n${C.bold("Note: Objects have changed outside of Terraform")}\n\nTerraform detected the following changes made outside of Terraform since the last "terraform apply" which may have affected this plan:\n`); plan.drift.forEach(d => x.print(d.deleted ? `  ${C.bold("# " + d.addr)} has been deleted` : `  ${C.bold("# " + d.addr)} has changed\n  ${C.yellow("~")} ${d.keys.join(", ")} changed outside of Terraform`)); x.print(""); }
  const acts = plan.res.filter(r => r.action !== "noop");
  if (!acts.length) { x.print(`\n${C.green(C.bold("No changes."))} ${C.bold("Your infrastructure matches the configuration.")}\n\nTerraform has compared your real infrastructure against your configuration and found no differences, so no changes are needed.`); return acts; }
  x.print(`\nTerraform used the selected providers to generate the following execution plan. Resource actions are indicated with the following symbols:\n${[...new Set(acts.map(a => a.action))].map(a => `  ${sym[a]} ${{ create: "create", update: "update in-place", replace: "destroy and then create replacement", delete: "destroy" }[a]}`).join("\n")}\n\nTerraform will perform the following actions:\n`);
  for (const a of acts) {
    const title = { create: "will be created", update: "will be updated in-place", replace: "must be replaced", delete: "will be destroyed" }[a.action];
    x.print(`${C.bold(`  # ${a.addr} ${title}`)}${a.deletedOutside ? C.dim(" (it was deleted outside of Terraform)") : ""}`);
    x.print(`  ${sym[a.action]} resource "${a.type}" "${a.name}" {`);
    const src = a.action === "delete" ? a.before : a.attrs; const keys = Object.keys(src || {}).sort();
    const wide = Math.max(...keys.map(k => k.length), 1);
    for (const k of keys) {
      if (a.action === "update" && JSON.stringify(a.before[k]) === JSON.stringify(a.attrs[k])) continue;
      const v = src[k]; const s = a.action === "update" || (a.action === "replace" && a.before && JSON.stringify(a.before[k]) !== JSON.stringify(v) && !isUnk(v)) ? `${TF.fmtVal(a.before[k], "      ")} ${C.yellow("->")} ${TF.fmtVal(v, "      ")}` : TF.fmtVal(v, "      ");
      x.print(`      ${a.action === "delete" ? C.red("-") : a.action === "update" || a.action === "replace" && a.before && JSON.stringify(a.before[k]) !== JSON.stringify(v) ? C.yellow("~") : C.green("+")} ${k.padEnd(wide)} = ${s}${a.replaceWhy && a.replaceWhy.includes(k) ? C.red(" # forces replacement") : ""}`);
    }
    x.print("    }\n");
  }
  const n = t => acts.filter(a => a.action === t || (a.action === "replace" && (t === "create" || t === "delete"))).length;
  x.print(`${C.bold("Plan:")} ${n("create")} to add, ${acts.filter(a => a.action === "update").length} to change, ${n("delete")} to destroy.`);
  const outs = Object.entries(plan.outs); if (outs.length) x.print(`\nChanges to Outputs:\n${outs.map(([k, v]) => `  ${C.green("+")} ${k} = ${TF.fmtVal(v, "  ")}`).join("\n")}`);
  return acts;
};
TF.apply = (w, x, dir, cfg, vals, st, plan) => {
  const acts = plan.res.filter(r => r.action !== "noop"); x.slow();
  const stRes = key => { const k = st.resources.find(r => r.mode === "managed" && r.type === key.type && r.name === key.name); if (k) return k; const n = { mode: "managed", type: key.type, name: key.name, provider: `provider["registry.terraform.io/${TF.providers[key.type.split("_")[0]] || "hashicorp/aws"}"]`, instances: [] }; st.resources.push(n); return n; };
  const secs = t => ({ aws_instance: 32, aws_lb: 154, aws_security_group: 3, aws_s3_bucket: 2, aws_key_pair: 1 }[t] || 1);
  // deletes first (reverse order), then creates/updates in plan order (dependencies first)
  for (const a of acts.filter(a => a.action === "delete").reverse()) { x.print(`${C.bold(a.addr)}: Destroying... [id=${a.before.id}]`); try { TF.destroy(w, a.type, a.before); } catch (e) { x.error(`${C.red("╷\n│ Error: " + e.message + "\n╵")}`); return 1; } const r = stRes(a); r.instances = r.instances.filter(i => (i.index_key ?? null) !== a.key); x.print(`${C.bold(a.addr)}: Destruction complete after ${secs(a.type) > 5 ? Math.round(secs(a.type) / 2) : 1}s`); }
  // resolve unknowns as we go: re-plan after each create so later resources see real IDs
  let replanned = plan; const done = new Set();
  for (let guard = 0; guard < 200; guard++) {
    const next = replanned.res.find(a => a.action !== "noop" && a.action !== "delete" && !done.has(a.addr) && !Object.values(a.attrs).some(v => isUnk(v) && false));
    if (!next) break;
    const a = next; done.add(a.addr);
    const cfgAttrs = {}; for (const [k, v] of Object.entries(a.attrs)) if (!(TF.schemas[a.type]?.computed || []).includes(k) || !isUnk(v)) cfgAttrs[k] = v;
    if (Object.values(cfgAttrs).some(isUnk)) { x.error(C.red(`╷\n│ Error: [sim] ${a.addr} depends on a value that isn't known yet\n╵`)); return 1; }
    try {
      const verb = a.action === "update" ? "Modifying" : "Creating";
      if (a.action === "replace") { x.print(`${C.bold(a.addr)}: Destroying... [id=${a.before.id}]`); TF.destroy(w, a.type, a.before); x.print(`${C.bold(a.addr)}: Destruction complete after 1s`); }
      x.print(`${C.bold(a.addr)}: ${verb}...${a.action === "update" ? ` [id=${a.before.id}]` : ""}`);
      if (secs(a.type) >= 10) for (let s = 10; s < secs(a.type); s += 10) x.print(`${C.bold(a.addr)}: Still ${verb.toLowerCase()}... [${s}s elapsed]`);
      const attrs = a.action === "update" ? TF.update(w, a.type, a.before, cfgAttrs) : TF.create(w, a.type, cfgAttrs, a.key);
      const r = stRes(a); r.instances = r.instances.filter(i => (i.index_key ?? null) !== a.key); r.instances.push({ ...(a.key !== null ? { index_key: a.key } : {}), schema_version: 1, attributes: attrs });
      r.instances.sort((p, q) => String(p.index_key).localeCompare(String(q.index_key), undefined, { numeric: true }));
      x.print(`${C.bold(a.addr)}: ${a.action === "update" ? "Modifications" : "Creation"} complete after ${secs(a.type)}s [id=${attrs.id}]`);
      Sim.tick(w, Math.max(1, Math.round(secs(a.type) / 10)));
    } catch (e) { TF.stateWrite(w, x, dir, st); x.error(C.red(`╷\n│ Error: ${e.message}\n│\n│   with ${a.addr},\n╵`)); return 1; }
    const p2 = TF.plan(w, x, dir, cfg, vals, st, { noRefresh: true }); if (p2.err) break; replanned = { ...p2, res: p2.res.filter(r => r.action !== "delete") };
  }
  const fin = TF.plan(w, x, dir, cfg, vals, st, { noRefresh: true });
  st.outputs = {}; for (const [k, v] of Object.entries(fin.outs || {})) st.outputs[k] = { value: v, type: Array.isArray(v) ? ["tuple", []] : typeof v };
  TF.stateWrite(w, x, dir, st);
  const n = t => acts.filter(a => a.action === t || (a.action === "replace" && (t === "create" || t === "delete"))).length;
  x.print(`\n${C.green(C.bold(`Apply complete! Resources: ${n("create")} added, ${acts.filter(a => a.action === "update").length} changed, ${n("delete")} destroyed.`))}`);
  TF.printOutputs(x, st);
  Sim.fx(w, { type: "packet", path: ["laptop", "aws"], ok: true, label: "apply" });
  return 0;
};
TF.printOutputs = (x, st) => { const o = Object.entries(st.outputs || {}); if (o.length) x.print(`\n${C.green(C.bold("Outputs:"))}\n\n` + o.map(([k, v]) => `${k} = ${TF.fmtVal(v.value)}`).join("\n")); };
Sim.cmds.terraform = (x, a) => {
  const w = x.w; AWS.ensure(w); const dir = x.f.cwd;
  let i = 0; const opts = { vars: {}, varFiles: [], auto: false, out: null, refreshOnly: false, destroy: false };
  const sub = a[0]; const rest = a.slice(1);
  for (let k = 0; k < rest.length; k++) { const s = rest[k]; if (s === "-auto-approve" || s === "--auto-approve") opts.auto = true; else if (s === "-var") { const [n, ...v] = rest[++k].split("="); opts.vars[n] = v.join("="); } else if (s.startsWith("-var=")) { const [n, ...v] = s.slice(5).replace(/^['"]|['"]$/g, "").split("="); opts.vars[n] = v.join("="); } else if (s === "-var-file" || s.startsWith("-var-file=")) opts.varFiles.push(s.includes("=") ? s.split("=")[1] : rest[++k]); else if (s.startsWith("-out=")) opts.out = s.slice(5); else if (s === "-refresh-only") opts.refreshOnly = true; else if (s === "-destroy") opts.destroy = true; else if (s === "-check") opts.check = true; else if (s === "-raw") opts.raw = true; else if (s === "-json") opts.json = true; else if (s === "-migrate-state" || s === "-force-copy") opts.migrate = true; else if (s === "-reconfigure") opts.reconf = true; else if (s === "-recursive" || s === "-diff" || s === "-input=false" || s === "-no-color") continue; else opts.args = [...(opts.args || []), s]; }
  if (!sub || sub === "-help" || sub === "--help") { x.print("Usage: terraform [global options] <subcommand> [args]\n\nMain commands:\n  init          Prepare your working directory for other commands\n  validate      Check whether the configuration is valid\n  plan          Show changes required by the current configuration\n  apply         Create or update infrastructure\n  destroy       Destroy previously-created infrastructure\n\nAll other commands:\n  fmt, output, show, state, version"); return 0; }
  if (sub === "version" || sub === "-v" || sub === "-version") { x.print("Terraform v1.9.8\non linux_amd64"); return 0; }
  if (sub === "fmt") {
    const files = FS.ls(x.h, dir).filter(n => /\.tf(vars)?$/.test(n)); const changed = [];
    for (const f of files) { const t = FS.read(x.h, dir + "/" + f); const r = Parse.hcl(t, f); if (!r.ok) { x.error(`\x1b[31m╷\n│ ${r.error.replace(/\n/g, "\n│ ")}\n╵\x1b[0m`); return 2; } const n = Parse.hclFmt(t).replace(/\n*$/, "\n"); if (n !== t) { changed.push(f); if (!opts.check) FS.write(x.h, dir + "/" + f, n); } }
    changed.forEach(f => x.print(f)); return opts.check && changed.length ? 3 : 0;
  }
  const L = TF.load(x, dir); if (L.err) { x.error(L.err); return 1; }
  const cfg = L.cfg;
  for (const p of [...Object.keys(cfg.required), ...Object.keys(cfg.providers), ...cfg.resources.map(r => r.type.split("_")[0])]) if (!TF.providers[p]) { x.error(`\x1b[31m╷\n│ Error: Failed to query available provider packages\n│\n│ Could not retrieve the list of available versions for provider hashicorp/${p}: provider registry registry.terraform.io does not have a provider named registry.terraform.io/hashicorp/${p}\n╵\x1b[0m`); return 1; }
  const inited = FS.get(x.h, dir + "/.terraform/terraform.tfstate");
  if (sub === "init") {
    x.slow(); const be = cfg.backend; const prevBe = TF.backendOf(x, dir);
    x.print(C.bold("Initializing the backend..."));
    if (be && be.type === "s3") {
      const bc = Object.fromEntries(Object.entries(be.cfg).map(([k, v]) => [k, TF.eval(v, { ref: () => UNK })]));
      if (!AWS.ensure(w).buckets[bc.bucket]) { x.error(`\x1b[31m╷\n│ Error: Failed to get existing workspaces: S3 bucket "${bc.bucket}" does not exist.\n│\n│ The referenced S3 bucket must have been previously created. If the S3 bucket\n│ was created within the last minute, please wait for a minute or two and try\n│ again.\n╵\x1b[0m`); return 1; }
      if (bc.dynamodb_table && !w.aws.tables[bc.dynamodb_table]) { x.error(`\x1b[31m╷\n│ Error: error acquiring the state lock: ResourceNotFoundException: Requested resource not found (table ${bc.dynamodb_table})\n╵\x1b[0m`); return 1; }
      const local = FS.read(x.h, dir + "/terraform.tfstate");
      if (local && JSON.parse(local).resources.length && (!prevBe || prevBe.type !== "s3")) {
        if (!opts.migrate) { x.print(`Initializing the backend...\nDo you want to copy existing state to the new backend?\n  Pre-existing state was found while migrating the previous "local" backend to the\n  newly configured "s3" backend. No existing state was found in the newly\n  configured "s3" backend. Do you want to copy this state to the new "s3"\n  backend? Enter "yes" to copy and "no" to start with an empty state.\n`); x.ask("  Enter a value: ", "tfMigrate", { dir, bc, cmd: "terraform init" }); return 0; }
        TF.migrate(w, x, dir, bc);
      }
      FS.write(x.h, dir + "/.terraform/terraform.tfstate", JSON.stringify({ backend: { type: "s3", cfg: bc } }), { o: x.user });
      x.print(`\n${C.green("Successfully configured the backend \"s3\"! Terraform will automatically\nuse this backend unless the backend configuration changes.")}`);
    } else FS.write(x.h, dir + "/.terraform/terraform.tfstate", JSON.stringify({ backend: null }), { o: x.user });
    const provs = [...new Set(cfg.resources.map(r => r.type.split("_")[0]).concat(Object.keys(cfg.providers)))];
    x.print(`\n${C.bold("Initializing provider plugins...")}\n${provs.map(p => `- Finding latest version of ${TF.providers[p]}...\n- Installing ${TF.providers[p]} v${p === "aws" ? "5.80.0" : "1.2.0"}...\n- Installed ${TF.providers[p]} v${p === "aws" ? "5.80.0" : "1.2.0"} (signed by HashiCorp)`).join("\n")}\n\nTerraform has created a lock file ${C.bold(".terraform.lock.hcl")} to record the provider\nselections it made above.\n\n${C.green(C.bold("Terraform has been successfully initialized!"))}\n\nYou may now begin working with Terraform. Try running "terraform plan" to see\nany changes that are required for your infrastructure.`);
    FS.write(x.h, dir + "/.terraform.lock.hcl", provs.map(p => `provider "registry.terraform.io/${TF.providers[p]}" {\n  version = "${p === "aws" ? "5.80.0" : "1.2.0"}"\n}\n`).join("\n"), { o: x.user });
    return 0;
  }
  if (!inited) { x.error(`\x1b[31m╷\n│ Error: Inconsistent dependency lock file\n│\n│ The following dependency selections recorded in the lock file are inconsistent with the current configuration:\n│   - provider registry.terraform.io/hashicorp/aws: required by this configuration but no version is selected\n│\n│ To make the initial dependency selections that will initialize the dependency lock file, run:\n│   terraform init\n╵\x1b[0m`); return 1; }
  const be = TF.backendOf(x, dir); if (cfg.backend && (!be || be.type !== cfg.backend.type)) { x.error(`\x1b[31m╷\n│ Error: Backend initialization required, please run "terraform init"\n│\n│ Reason: Initial configuration of the requested backend "${cfg.backend.type}"\n╵\x1b[0m`); return 1; }
  if (sub === "validate") { const errs = TF.validate(cfg); if (errs.length) { errs.forEach(e => x.error(`\x1b[31m╷\n│ ${e.replace(/\n/g, "\n│ ")}\n╵\x1b[0m`)); return 1; } x.print(`${C.green(C.bold("Success!"))} The configuration is valid.`); return 0; }
  const errs = TF.validate(cfg); if (errs.length) { errs.forEach(e => x.error(`\x1b[31m╷\n│ ${e.replace(/\n/g, "\n│ ")}\n╵\x1b[0m`)); return 1; }
  const V = TF.varValues(x, dir, cfg, opts); if (V.err) { x.error(V.err); return 1; }
  const st = TF.stateRead(w, x, dir);
  if (sub === "output") {
    const outs = st.outputs || {}; const name = (opts.args || [])[0];
    if (name) { if (!outs[name]) { x.error(`\x1b[31m╷\n│ Error: Output "${name}" not found\n│\n│ The output variable requested could not be found in the state file. If you recently added this to your configuration, be sure to run \`terraform apply\`, since the state won't be updated with new output variables until that command is run.\n╵\x1b[0m`); return 1; } const v = outs[name].value; x.print(opts.json ? JSON.stringify(v) : opts.raw ? (typeof v === "string" ? v : JSON.stringify(v)) + Sim.NONL : TF.fmtVal(v)); return 0; }
    if (opts.json) { x.print(JSON.stringify(Object.fromEntries(Object.entries(outs).map(([k, v]) => [k, { value: v.value, sensitive: false }])), null, 2)); return 0; }
    if (!Object.keys(outs).length) { x.print(`${C.yellow("╷\n│ Warning: No outputs found\n│\n│ The state file either has no outputs defined, or all the defined outputs are empty.\n╵")}`); return 0; }
    Object.entries(outs).forEach(([k, v]) => x.print(`${k} = ${TF.fmtVal(v.value)}`)); return 0;
  }
  if (sub === "show") { if (!st.resources.length) { x.print("No state."); return 0; } for (const r of st.resources) for (const i of r.instances) x.print(`# ${TF.addr(r, i.index_key)}:\nresource "${r.type}" "${r.name}" {\n${Object.entries(i.attributes).map(([k, v]) => `    ${k} = ${TF.fmtVal(v, "    ")}`).join("\n")}\n}\n`); TF.printOutputs(x, st); return 0; }
  if (sub === "state") {
    const [verb, addr] = opts.args || [];
    if (verb === "list") { st.resources.forEach(r => r.instances.forEach(i => x.print(TF.addr(r, i.index_key)))); return 0; }
    const find = () => { for (const r of st.resources) for (const i of r.instances) if (TF.addr(r, i.index_key) === addr) return { r, i }; return null; };
    if (verb === "show") { const f = find(); if (!f) { x.error(`No instance found for the given address!\n\nThis command requires that the address references one specific instance.`); return 1; } x.print(`# ${addr}:\nresource "${f.r.type}" "${f.r.name}" {\n${Object.entries(f.i.attributes).map(([k, v]) => `    ${k} = ${TF.fmtVal(v, "    ")}`).join("\n")}\n}`); return 0; }
    if (verb === "rm") { const f = find(); if (!f) { x.error("Error: Invalid target address"); return 1; } f.r.instances = f.r.instances.filter(z => z !== f.i); TF.stateWrite(w, x, dir, st); x.print(`Removed ${addr}\nSuccessfully removed 1 resource instance(s).`); return 0; }
    x.print("Usage: terraform state <list|show|rm> [address]"); return 1;
  }
  if (sub === "plan" || sub === "apply" || sub === "destroy" || sub === "refresh") {
    if (sub === "apply" && opts.args && opts.args[0] && FS.read(x.h, Sim.resolvePath(x.f, opts.args[0]))) opts.auto = true; // saved plan file
    x.slow();
    if (st.resources.length) x.print(st.resources.flatMap(r => r.instances.map(i => `${C.bold(TF.addr(r, i.index_key))}: Refreshing state... [id=${i.attributes.id}]`)).join("\n"));
    const destroying = sub === "destroy" || opts.destroy;
    const plan = destroying ? { res: st.resources.flatMap(r => r.instances.map(i => ({ addr: TF.addr(r, i.index_key), type: r.type, name: r.name, key: i.index_key ?? null, action: "delete", before: i.attributes }))), outs: {}, drift: [] } : TF.plan(w, x, dir, cfg, V.vals, st);
    if (plan.err) { x.error(plan.err.startsWith("\x1b") ? plan.err : C.red("╷\n│ " + plan.err.replace(/\n/g, "\n│ ") + "\n╵")); return 1; }
    if (opts.refreshOnly || sub === "refresh") { if (!plan.drift.length) { x.print(`\n${C.green(C.bold("No changes."))} Your infrastructure still matches the configuration.`); return 0; } TF.printPlan(x, { ...plan, res: [] }); if (sub === "refresh" || opts.auto) { for (const r of st.resources) for (const i of r.instances) { const now = TF.read(w, r.type, i.attributes); if (now) i.attributes = now; } TF.stateWrite(w, x, dir, st); } return 0; }
    const acts = TF.printPlan(x, plan);
    if (sub === "plan") { if (opts.out) { FS.write(x.h, Sim.resolvePath(x.f, opts.out), "(binary plan file)", { o: x.user }); x.print(`\nSaved the plan to: ${opts.out}\n\nTo perform exactly these actions, run the following command to apply:\n    terraform apply "${opts.out}"`); } else if (acts.length) x.print(`\n${C.dim("─".repeat(60))}\n\nNote: You didn't use the -out option to save this plan, so Terraform can't guarantee to take exactly these actions if you run "terraform apply" now.`); return 0; }
    if (!acts.length) { if (sub === "apply") { st.outputs = {}; for (const [k, v] of Object.entries(plan.outs || {})) st.outputs[k] = { value: v }; TF.stateWrite(w, x, dir, st); x.print(`\n${C.green(C.bold("Apply complete! Resources: 0 added, 0 changed, 0 destroyed."))}`); TF.printOutputs(x, st); } return 0; }
    if (!opts.auto) { x.print(destroying ? `\n${C.bold("Do you really want to destroy all resources?")}\n  Terraform will destroy all your managed infrastructure, as shown above.\n  There is no undo. Only 'yes' will be accepted to confirm.\n` : `\n${C.bold("Do you want to perform these actions?")}\n  Terraform will perform the actions described above.\n  Only 'yes' will be accepted to approve.\n`); x.ask("  Enter a value: ", "tfApply", { dir, destroy: destroying, opts, cmd: "terraform " + sub }); return 0; }
    return destroying ? TF.destroyAll(w, x, dir, st, plan) : TF.apply(w, x, dir, cfg, V.vals, st, plan);
  }
  x.error(`Terraform has no command named "${sub}".\n\nTo see all of Terraform's top-level commands, run:\n  terraform -help`); return 1;
};
TF.destroyAll = (w, x, dir, st, plan) => {
  x.slow();
  for (const a of plan.res.slice().reverse()) { x.print(`${C.bold(a.addr)}: Destroying... [id=${a.before.id}]`); try { TF.destroy(w, a.type, a.before); } catch (e) { TF.stateWrite(w, x, dir, st); x.error(C.red(`╷\n│ Error: ${e.message}\n╵`)); return 1; } const r = st.resources.find(z => z.type === a.type && z.name === a.name); r.instances = r.instances.filter(i => (i.index_key ?? null) !== a.key); x.print(`${C.bold(a.addr)}: Destruction complete after ${a.type === "aws_instance" ? 31 : a.type === "aws_lb" ? 3 : 1}s`); }
  st.resources = st.resources.filter(r => r.instances.length); st.outputs = {}; TF.stateWrite(w, x, dir, st); Sim.tick(w, 3);
  x.print(`\n${C.green(C.bold(`Destroy complete! Resources: ${plan.res.length} destroyed.`))}`); return 0;
};
TF.migrate = (w, x, dir, bc) => { const local = FS.read(x.h, dir + "/terraform.tfstate"); AWS.ensure(w).buckets[bc.bucket].objects[bc.key] = local; FS.rm(x.h, dir + "/terraform.tfstate"); FS.write(x.h, dir + "/terraform.tfstate.backup", local, { o: x.user }); x.print(`\nSuccessfully copied the state to the new "s3" backend.`); };
Sim.cont.tfApply = (x, ans, d) => {
  if (ans !== "yes") { x.print(`\n${C.red("╷\n│ Error: " + (d.destroy ? "Destroy" : "Apply") + " cancelled\n╵")}`); return 1; }
  const w = x.w, L = TF.load(x, d.dir), V = TF.varValues(x, d.dir, L.cfg, d.opts), st = TF.stateRead(w, x, d.dir);
  if (d.destroy) { const plan = { res: st.resources.flatMap(r => r.instances.map(i => ({ addr: TF.addr(r, i.index_key), type: r.type, name: r.name, key: i.index_key ?? null, action: "delete", before: i.attributes }))) }; return TF.destroyAll(w, x, d.dir, st, plan); }
  const plan = TF.plan(w, x, d.dir, L.cfg, V.vals, st); x.print(""); return TF.apply(w, x, d.dir, L.cfg, V.vals, st, plan);
};
Sim.cont.tfMigrate = (x, ans, d) => { const w = x.w; if (ans === "yes") TF.migrate(w, x, d.dir, d.bc); FS.write(x.h, d.dir + "/.terraform/terraform.tfstate", JSON.stringify({ backend: { type: "s3", cfg: d.bc } }), { o: x.user }); x.print(`\n${C.green("Successfully configured the backend \"s3\"! Terraform will automatically\nuse this backend unless the backend configuration changes.")}\n\n${C.green(C.bold("Terraform has been successfully initialized!"))}`); return 0; };

/* ---------- the aws CLI ---------- */
// a tiny JMESPath: a.b, [], [0], [*], [a,b] and {A:a}
AWS.jmes = (v, expr) => {
  if (!expr) return v;
  const toks = expr.match(/\[\]|\[\*\]|\[\d+\]|\[[^\]]+\]|\{[^}]+\}|[\w-]+/g) || [];
  let cur = v, proj = false;
  const apply = (x, t) => { if (x == null) return null; if (/^\[\d+\]$/.test(t)) return Array.isArray(x) ? x[Number(t.slice(1, -1))] : null; if (/^\[.+\]$/.test(t)) return t.slice(1, -1).split(",").map(k => AWS.jmes(x, k.trim())); if (/^\{.+\}$/.test(t)) return Object.fromEntries(t.slice(1, -1).split(",").map(p => { const [k, e] = p.split(":"); return [k.trim(), AWS.jmes(x, e.trim())]; })); return x[t]; };
  for (const t of toks) {
    if (t === "[]" || t === "[*]") { cur = proj ? cur.flat() : [].concat(cur || []); proj = true; continue; }
    cur = proj ? cur.map(e => apply(e, t)).filter(e => e != null) : apply(cur, t);
  }
  return cur;
};
AWS.out = (x, v, f) => {
  const q = f.query ? AWS.jmes(v, f.query.replace(/^['"]|['"]$/g, "")) : v;
  if (f.output === "text") { const flat = r => Array.isArray(r) ? r.map(e => (Array.isArray(e) ? e.join("\t") : typeof e === "object" ? Object.values(e).join("\t") : e)).join("\n") : typeof r === "object" && r ? Object.values(r).join("\t") : String(r); x.print(flat(q)); return 0; }
  if (f.output === "table" && Array.isArray(q)) { x.print(Sim.table(q.map(r => Array.isArray(r) ? r : typeof r === "object" ? Object.values(r) : [r]))); return 0; }
  x.print(JSON.stringify(q, null, 4)); return 0;
};
AWS.readJson = (x, v) => { if (v == null) return null; const s = String(v); const t = s.startsWith("file://") ? FS.read(x.h, Sim.resolvePath(x.f, s.slice(7))) : s; if (t == null) Sim.die(255, `\nError parsing parameter: Unable to load paramfile ${s}, text contents could not be decoded.`); try { return JSON.parse(t); } catch (e) { Sim.die(252, `\nAn error occurred (MalformedPolicyDocument) when calling the operation: Syntax errors in policy.`); } };
Sim.cmds.aws = (x, a) => {
  const w = x.w, A = AWS.ensure(w);
  const [svc, op, ...r] = a; const [f] = flags(r, "query: output: region: instance-ids: group-id: group-ids: protocol: port: cidr: source-group: user-name: role-name: policy-name: policy-arn: policy-document: assume-role-policy-document: access-key-id: status: url: client-id-list: thumbprint-list: action-names: resource-arns: policy-source-arn: target-group-arn: target-group-arns: name: filters: bucket: key: body: names:");
  if (!svc || svc === "help") { x.print("usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]\n\n  sts, s3, ec2, elbv2, iam, eks, configure"); return 0; }
  if (svc === "--version") { x.print("aws-cli/2.22.0 Python/3.12.6 Linux/6.8.0 exe/x86_64.ubuntu.24"); return 0; }
  if (svc === "configure") { if (op === "list") x.print(`      Name                    Value             Type    Location\n      ----                    -----             ----    --------\n   profile                <not set>             None    None\naccess_key     ****************7XQZ shared-credentials-file\nsecret_key     ****************k2Lp shared-credentials-file\n    region             ${REGION}      config-file    ~/.aws/config`); else x.print(C.dim("[sim] your laptop is already configured with an admin profile")); return 0; }
  const op1 = (action, res, name) => AWS.authz(w, x, action, res, name);
  switch (`${svc} ${op}`) {
    case "sts get-caller-identity": { const me = AWS.whoami(w, x); if (me.err) Sim.die(253, me.msg); return AWS.out(x, { UserId: me.type === "role" ? "AROA" + Sim.hash(me.name).toUpperCase() + ":" + me.arn.split("/").pop() : "AIDA" + Sim.hash(me.name).toUpperCase(), Account: ACCOUNT, Arn: me.arn }, f); }
    case "s3 ls": { if (!r[0] || r[0].startsWith("-")) { op1("s3:ListAllMyBuckets", "*", "ListBuckets"); Object.values(A.buckets).forEach(b => x.print(`2026-12-02 09:00:00 ${b.name}`)); return 0; } const b = r[0].replace(/^s3:\/\//, "").split("/")[0]; op1("s3:ListBucket", `arn:aws:s3:::${b}`, "ListObjectsV2"); if (!A.buckets[b]) Sim.die(254, `\nAn error occurred (NoSuchBucket) when calling the ListObjectsV2 operation: The specified bucket does not exist`); Object.entries(A.buckets[b].objects).forEach(([k, v]) => x.print(`2026-12-02 09:00:00 ${String(v.length).padStart(10)} ${k}`)); return 0; }
    case "s3 mb": { const b = (r[0] || "").replace(/^s3:\/\//, ""); op1("s3:CreateBucket", `arn:aws:s3:::${b}`, "CreateBucket"); if (A.buckets[b]) Sim.die(1, `make_bucket failed: s3://${b} An error occurred (BucketAlreadyOwnedByYou) when calling the CreateBucket operation`); A.buckets[b] = { name: b, objects: {}, created: w.tick }; x.print(`make_bucket: ${b}`); return 0; }
    case "s3 rb": { const b = (r[0] || "").replace(/^s3:\/\//, ""); op1("s3:DeleteBucket", `arn:aws:s3:::${b}`, "DeleteBucket"); delete A.buckets[b]; x.print(`remove_bucket: ${b}`); return 0; }
    case "s3 cp": case "s3 sync": {
      const [src, dst] = r.filter(s => !s.startsWith("-"));
      if (/^s3:\/\//.test(dst || "")) { const [b, ...kp] = dst.slice(5).split("/"); const files = op === "sync" ? Object.keys(x.h.fs).filter(k => k.startsWith(Sim.resolvePath(x.f, src) + "/") && x.h.fs[k].t === "f").map(k => [k, k.slice(Sim.resolvePath(x.f, src).length + 1)]) : [[Sim.resolvePath(x.f, src), kp.join("/") || Sim.basename(src)]];
        for (const [p, key] of files) { const k = op === "sync" ? (kp.filter(Boolean).concat(key)).join("/") : key; op1("s3:PutObject", `arn:aws:s3:::${b}/${k}`, "PutObject"); if (!A.buckets[b]) Sim.die(1, `upload failed: ${src} to ${dst} An error occurred (NoSuchBucket) when calling the PutObject operation: The specified bucket does not exist`); A.buckets[b].objects[k] = FS.read(x.h, p) || ""; x.print(`upload: ${p.replace(x.f.cwd + "/", "")} to s3://${b}/${k}`); } return 0; }
      const [b, ...kp] = src.slice(5).split("/"); op1("s3:GetObject", `arn:aws:s3:::${b}/${kp.join("/")}`, "GetObject"); const obj = A.buckets[b] && A.buckets[b].objects[kp.join("/")]; if (obj == null) Sim.die(1, `fatal error: An error occurred (404) when calling the HeadObject operation: Key "${kp.join("/")}" does not exist`); if (dst === "-") x.print(obj); else FS.write(x.h, Sim.resolvePath(x.f, dst || Sim.basename(src)), obj, { o: x.user }); return 0;
    }
    case "ec2 describe-instances": {
      op1("ec2:DescribeInstances", "*", "DescribeInstances");
      let list = Object.values(A.instances);
      if (f["instance-ids"]) list = list.filter(i => f["instance-ids"].split(/[\s,]+/).includes(i.id));
      if (f.filters) { const m = f.filters.match(/Name=([\w:-]+),Values=([^\s]+)/); if (m) list = list.filter(i => { const vals = m[2].split(","); const v = m[1].startsWith("tag:") ? i.tags[m[1].slice(4)] : m[1] === "instance-state-name" ? i.state : i[m[1]]; return vals.some(p => AWS.match(p, v || "")); }); }
      return AWS.out(x, { Reservations: list.map(i => ({ Instances: [{ InstanceId: i.id, ImageId: i.ami, InstanceType: i.instance_type, State: { Name: i.state }, PublicIpAddress: i.public_ip || undefined, PrivateIpAddress: i.private_ip, SecurityGroups: i.vpc_security_group_ids.map(g => ({ GroupId: g, GroupName: (A.sgs[g] || {}).name })), Tags: Object.entries(i.tags).map(([Key, Value]) => ({ Key, Value })), KeyName: i.key_name || undefined, SubnetId: i.subnet_id, VpcId: (A.subnets[i.subnet_id] || {}).vpc_id }] })) }, f);
    }
    case "ec2 terminate-instances": case "ec2 stop-instances": case "ec2 start-instances": {
      const ids = [...new Set((f["instance-ids"] || "").split(/[\s,]+/).filter(Boolean).concat(r.filter(s => /^i-/.test(s))))];
      const act = { "terminate-instances": "TerminateInstances", "stop-instances": "StopInstances", "start-instances": "StartInstances" }[op]; op1("ec2:" + act, "*", act);
      const out = []; for (const id of ids) { const i = A.instances[id]; if (!i) Sim.die(254, `\nAn error occurred (InvalidInstanceID.NotFound) when calling the ${act} operation: The instance ID '${id}' does not exist`); const prev = i.state; const h = w.hosts[i.host];
        if (op === "terminate-instances") AWS.terminate(w, id); else if (op === "stop-instances") { i.state = "stopped"; if (h) h.up = false; } else { i.state = "running"; if (h) Sim.reboot(w, h); }
        out.push({ InstanceId: id, CurrentState: { Name: op === "terminate-instances" ? "shutting-down" : op === "stop-instances" ? "stopping" : "pending" }, PreviousState: { Name: prev } }); }
      return AWS.out(x, { [op === "terminate-instances" ? "TerminatingInstances" : op === "stop-instances" ? "StoppingInstances" : "StartingInstances"]: out }, f);
    }
    case "ec2 describe-security-groups": { op1("ec2:DescribeSecurityGroups", "*", "DescribeSecurityGroups"); let list = Object.values(A.sgs); if (f["group-ids"]) list = list.filter(g => f["group-ids"].split(/[\s,]+/).includes(g.id)); if (f.filters) { const m = f.filters.match(/Name=([\w:-]+),Values=([^\s]+)/); if (m && m[1] === "group-name") list = list.filter(g => m[2].split(",").some(p => AWS.match(p, g.name))); } return AWS.out(x, { SecurityGroups: list.map(g => ({ GroupId: g.id, GroupName: g.name, VpcId: g.vpc_id, IpPermissions: g.ingress.map(rr => ({ IpProtocol: rr.protocol, FromPort: rr.from_port, ToPort: rr.to_port, IpRanges: rr.cidr_blocks.map(c => ({ CidrIp: c })), UserIdGroupPairs: rr.security_groups.map(s => ({ GroupId: s })) })) })) }, f); }
    case "ec2 authorize-security-group-ingress": case "ec2 revoke-security-group-ingress": {
      const act = op === "authorize-security-group-ingress" ? "AuthorizeSecurityGroupIngress" : "RevokeSecurityGroupIngress"; op1("ec2:" + act, "*", act);
      const g = A.sgs[f["group-id"]]; if (!g) Sim.die(254, `\nAn error occurred (InvalidGroup.NotFound) when calling the ${act} operation: The security group '${f["group-id"]}' does not exist`);
      const port = String(f.port || "0"), [fp, tp] = port.includes("-") ? port.split("-").map(Number) : [Number(port), Number(port)];
      const rule = { from_port: fp, to_port: tp, protocol: f.protocol === "all" ? "-1" : f.protocol || "tcp", cidr_blocks: f.cidr ? [f.cidr] : [], security_groups: f["source-group"] ? [f["source-group"]] : [], self: false, description: "" };
      const same = q => q.from_port === rule.from_port && q.to_port === rule.to_port && q.protocol === rule.protocol && JSON.stringify(q.cidr_blocks) === JSON.stringify(rule.cidr_blocks) && JSON.stringify(q.security_groups) === JSON.stringify(rule.security_groups);
      if (op.startsWith("authorize")) { if (g.ingress.some(same)) Sim.die(254, `\nAn error occurred (InvalidPermission.Duplicate) when calling the ${act} operation: the specified rule "peer: ${f.cidr || f["source-group"]}, TCP, from port: ${fp}, to port: ${tp}, ALLOW" already exists`); g.ingress.push(rule); }
      else { const before = g.ingress.length; g.ingress = g.ingress.filter(q => !same(q)); if (before === g.ingress.length) Sim.die(254, `\nAn error occurred (InvalidPermission.NotFound) when calling the ${act} operation: The specified rule does not exist in this security group.`); }
      return AWS.out(x, { Return: true }, f);
    }
    case "elbv2 describe-load-balancers": op1("elasticloadbalancing:DescribeLoadBalancers", "*", "DescribeLoadBalancers"); return AWS.out(x, { LoadBalancers: Object.values(A.lbs).map(l => ({ LoadBalancerArn: l.arn, DNSName: l.dns_name, LoadBalancerName: l.name, Scheme: "internet-facing", State: { Code: "active" }, Type: "application" })) }, f);
    case "elbv2 describe-target-groups": op1("elasticloadbalancing:DescribeTargetGroups", "*", "DescribeTargetGroups"); return AWS.out(x, { TargetGroups: Object.values(A.tgs).map(t => ({ TargetGroupArn: t.arn, TargetGroupName: t.name, Port: t.port, Protocol: t.protocol, HealthCheckPath: (t.health_check || {}).path || "/" })) }, f);
    case "elbv2 describe-target-health": { op1("elasticloadbalancing:DescribeTargetHealth", "*", "DescribeTargetHealth"); const tg = Object.values(A.tgs).find(t => t.arn === f["target-group-arn"]); if (!tg) Sim.die(254, `\nAn error occurred (TargetGroupNotFound) when calling the DescribeTargetHealth operation: Target groups '${f["target-group-arn"]}' not found`); return AWS.out(x, { TargetHealthDescriptions: Object.values(A.attachments).filter(t => t.target_group_arn === tg.arn).map(t => ({ Target: { Id: t.target_id, Port: t.port || tg.port }, HealthCheckPort: String(t.port || tg.port), TargetHealth: { State: t.health || "initial", ...(t.health === "unhealthy" ? { Reason: t.reason, Description: t.reason === "Target.Timeout" ? "Request timed out" : t.reason === "Target.InvalidState" ? "Target is in the stopped state" : "Health checks failed" } : t.health === "initial" ? { Reason: "Elb.RegistrationInProgress", Description: "Target registration is in progress" } : {}) } })) }, f); }
    case "iam list-users": op1("iam:ListUsers", "*", "ListUsers"); return AWS.out(x, { Users: Object.values(A.iam.users).map(u => ({ UserName: u.name, Arn: `arn:aws:iam::${ACCOUNT}:user/${u.name}`, CreateDate: Sim.iso(SIM_BASE + (u.created || 0) * SIM_TICK_MS) })) }, f);
    case "iam list-access-keys": { op1("iam:ListAccessKeys", `arn:aws:iam::${ACCOUNT}:user/${f["user-name"]}`, "ListAccessKeys"); const u = A.iam.users[f["user-name"]]; if (!u) Sim.die(254, `\nAn error occurred (NoSuchEntity) when calling the ListAccessKeys operation: The user with name ${f["user-name"]} cannot be found.`); return AWS.out(x, { AccessKeyMetadata: u.keys.map(k => ({ UserName: u.name, AccessKeyId: k.id, Status: k.status, CreateDate: Sim.iso(SIM_BASE + k.created * SIM_TICK_MS) })) }, f); }
    case "iam get-access-key-last-used": { op1("iam:GetAccessKeyLastUsed", "*", "GetAccessKeyLastUsed"); for (const u of Object.values(A.iam.users)) { const k = u.keys.find(k => k.id === f["access-key-id"]); if (k) return AWS.out(x, { UserName: u.name, AccessKeyLastUsed: k.lastUsed != null ? { LastUsedDate: Sim.iso(SIM_BASE + k.lastUsed * SIM_TICK_MS), ServiceName: k.lastService || "s3", Region: REGION } : { ServiceName: "N/A", Region: "N/A" } }, f); } Sim.die(254, "\nAn error occurred (AccessDenied) when calling the GetAccessKeyLastUsed operation: The specified access key does not exist"); }
    case "iam update-access-key": case "iam delete-access-key": { const act = op === "update-access-key" ? "UpdateAccessKey" : "DeleteAccessKey"; op1("iam:" + act, "*", act); const u = A.iam.users[f["user-name"]]; const k = u && u.keys.find(k => k.id === f["access-key-id"]); if (!k) Sim.die(254, `\nAn error occurred (NoSuchEntity) when calling the ${act} operation: The Access Key with id ${f["access-key-id"]} cannot be found.`); if (op === "update-access-key") k.status = f.status; else { if (k.status === "Active" && !r.includes("--force")) {} u.keys = u.keys.filter(z => z !== k); } return 0; }
    case "iam create-policy": { op1("iam:CreatePolicy", "*", "CreatePolicy"); const doc = AWS.readJson(x, f["policy-document"]); const arn = `arn:aws:iam::${ACCOUNT}:policy/${f["policy-name"]}`; if (A.iam.policies[arn]) Sim.die(254, `\nAn error occurred (EntityAlreadyExists) when calling the CreatePolicy operation: A policy called ${f["policy-name"]} already exists. Duplicate names are not allowed.`); A.iam.policies[arn] = { arn, name: f["policy-name"], doc }; return AWS.out(x, { Policy: { PolicyName: f["policy-name"], Arn: arn, DefaultVersionId: "v1", AttachmentCount: 0 } }, f); }
    case "iam attach-user-policy": case "iam detach-user-policy": case "iam attach-role-policy": case "iam detach-role-policy": {
      const isRole = op.includes("role"), name = isRole ? f["role-name"] : f["user-name"]; op1("iam:" + op.replace(/(^|-)(\w)/g, (m, d, c) => c.toUpperCase()), "*", op);
      const ent = isRole ? A.iam.roles[name] : A.iam.users[name]; if (!ent) Sim.die(254, `\nAn error occurred (NoSuchEntity) when calling the operation: The ${isRole ? "role" : "user"} with name ${name} cannot be found.`);
      if (!A.iam.policies[f["policy-arn"]]) Sim.die(254, `\nAn error occurred (NoSuchEntity) when calling the operation: Policy ${f["policy-arn"]} does not exist or is not attachable.`);
      if (op.startsWith("attach")) { if (!ent.policies.includes(f["policy-arn"])) ent.policies.push(f["policy-arn"]); } else ent.policies = ent.policies.filter(p => p !== f["policy-arn"]);
      return 0;
    }
    case "iam list-attached-user-policies": case "iam list-attached-role-policies": { const ent = op.includes("role") ? A.iam.roles[f["role-name"]] : A.iam.users[f["user-name"]]; if (!ent) Sim.die(254, "\nAn error occurred (NoSuchEntity)"); return AWS.out(x, { AttachedPolicies: ent.policies.map(p => ({ PolicyName: (A.iam.policies[p] || {}).name, PolicyArn: p })) }, f); }
    case "iam get-policy-version": case "iam get-policy": { const p = A.iam.policies[f["policy-arn"]]; if (!p) Sim.die(254, "\nAn error occurred (NoSuchEntity)"); return AWS.out(x, { PolicyVersion: { Document: p.doc, VersionId: "v1", IsDefaultVersion: true } }, f); }
    case "iam simulate-principal-policy": {
      const arn = f["policy-source-arn"] || ""; const m = arn.match(/:(user|role)\/(.+)$/); if (!m) Sim.die(252, "\nAn error occurred (InvalidInput) when calling the SimulatePrincipalPolicy operation: Invalid ARN");
      const acts = (f["action-names"] || "").split(/[\s,]+/).filter(Boolean).concat(r.filter(s => /^\w+:\w+/.test(s))); const res = (f["resource-arns"] || "*").split(/[\s,]+/);
      return AWS.out(x, { EvaluationResults: acts.flatMap(ac => res.map(rs => ({ EvalActionName: ac, EvalResourceName: rs, EvalDecision: AWS.allowed(w, { type: m[1], name: m[2] }, ac, rs) ? "allowed" : "implicitDeny" }))) }, f);
    }
    case "iam create-role": { op1("iam:CreateRole", "*", "CreateRole"); const doc = AWS.readJson(x, f["assume-role-policy-document"]); if (A.iam.roles[f["role-name"]]) Sim.die(254, `\nAn error occurred (EntityAlreadyExists) when calling the CreateRole operation: Role with name ${f["role-name"]} already exists.`); A.iam.roles[f["role-name"]] = { name: f["role-name"], trust: doc, policies: [] }; return AWS.out(x, { Role: { RoleName: f["role-name"], Arn: `arn:aws:iam::${ACCOUNT}:role/${f["role-name"]}`, AssumeRolePolicyDocument: doc } }, f); }
    case "iam update-assume-role-policy": { const role = A.iam.roles[f["role-name"]]; if (!role) Sim.die(254, "\nAn error occurred (NoSuchEntity)"); role.trust = AWS.readJson(x, f["policy-document"]); return 0; }
    case "iam get-role": { const role = A.iam.roles[f["role-name"]]; if (!role) Sim.die(254, `\nAn error occurred (NoSuchEntity) when calling the GetRole operation: The role with name ${f["role-name"]} cannot be found.`); return AWS.out(x, { Role: { RoleName: role.name, Arn: `arn:aws:iam::${ACCOUNT}:role/${role.name}`, AssumeRolePolicyDocument: role.trust } }, f); }
    case "iam create-open-id-connect-provider": { op1("iam:CreateOpenIDConnectProvider", "*", "CreateOpenIDConnectProvider"); const arn = `arn:aws:iam::${ACCOUNT}:oidc-provider/${(f.url || "").replace(/^https:\/\//, "")}`; if (A.iam.oidc[arn]) Sim.die(254, `\nAn error occurred (EntityAlreadyExists) when calling the CreateOpenIDConnectProvider operation: Provider with url ${f.url} already exists.`); A.iam.oidc[arn] = { arn, url: f.url, clients: (f["client-id-list"] || "").split(",") }; return AWS.out(x, { OpenIDConnectProviderArn: arn }, f); }
    case "iam list-open-id-connect-providers": return AWS.out(x, { OpenIDConnectProviderList: Object.keys(A.iam.oidc).map(Arn => ({ Arn })) }, f);
    default:
      if (Sim.awsExtra && Sim.awsExtra[`${svc} ${op}`]) return Sim.awsExtra[`${svc} ${op}`](x, f, r);
      x.error(`\nusage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]\naws: error: argument operation: Invalid choice: '${op}' (this simulator supports the common ${svc} commands)`); return 252;
  }
};
// GitHub OIDC → AWS role (used by aws-actions/configure-aws-credentials in the CI simulator)
AWS.ghaCreds = (w, run, j, h, wi) => {
  const A = AWS.ensure(w); const log = [];
  if (wi["aws-access-key-id"]) {
    const u = Object.values(A.iam.users).find(u => u.keys.some(k => k.id === wi["aws-access-key-id"] && k.secret === wi["aws-secret-access-key"] && k.status === "Active"));
    if (!u) return { ok: false, log: ["Error: The security token included in the request is invalid."] };
    Object.assign(j.envVars, { AWS_ACCESS_KEY_ID: wi["aws-access-key-id"], AWS_SECRET_ACCESS_KEY: wi["aws-secret-access-key"], AWS_REGION: wi["aws-region"] || REGION });
    return { ok: true, log: ["Proceeding with IAM user credentials (long-lived keys)"] };
  }
  if (!wi["role-to-assume"]) return { ok: false, log: ["Error: Credentials could not be loaded, please check your action inputs: Could not load credentials from any providers"] };
  if (!GHA.permsAllow(run, "id-token", "write", j)) return { ok: false, log: ["Error: Credentials could not be loaded, please check your action inputs: Could not load credentials from any providers", C.dim("(the job needs  permissions: id-token: write  to request an OIDC token)")] };
  const roleName = wi["role-to-assume"].split("/").pop(), role = A.iam.roles[roleName];
  const deny = () => ({ ok: false, log: [`Error: Not authorized to perform sts:AssumeRoleWithWebIdentity`] });
  if (!role) return deny();
  const sub = run.event === "pull_request" ? `repo:${w.gh.repo}:pull_request` : `repo:${w.gh.repo}:ref:refs/heads/${run.branch}`;
  const ok = [].concat(role.trust.Statement || []).some(s => {
    if (s.Effect !== "Allow" || ![].concat(s.Action).includes("sts:AssumeRoleWithWebIdentity")) return false;
    const fed = s.Principal && s.Principal.Federated; if (!fed || !A.iam.oidc[fed] || !/token\.actions\.githubusercontent\.com/.test(fed)) return false;
    const c = s.Condition || {}; const eq = c.StringEquals || {}, like = c.StringLike || {};
    if (eq["token.actions.githubusercontent.com:aud"] && eq["token.actions.githubusercontent.com:aud"] !== "sts.amazonaws.com") return false;
    const subPat = eq["token.actions.githubusercontent.com:sub"] || like["token.actions.githubusercontent.com:sub"];
    if (!subPat) return false; // a trust policy without a sub condition would let any repo assume the role
    return [].concat(subPat).some(p => AWS.match(p, sub));
  });
  if (!ok) return deny();
  const token = "IQoJb3JpZ2lu" + Sim.b64(w, 24).replace(/[+/]/g, "x"); A.sessions[token] = { role: roleName, session: "GitHubActions", t: w.tick };
  Object.assign(j.envVars, { AWS_ACCESS_KEY_ID: "ASIA" + Sim.hex(w, 16).toUpperCase(), AWS_SECRET_ACCESS_KEY: Sim.b64(w, 40), AWS_SESSION_TOKEN: token, AWS_REGION: wi["aws-region"] || REGION });
  log.push(`Assuming role with OIDC`, `Authenticated as assumedRoleId AROA${Sim.hash(roleName).toUpperCase()}:GitHubActions`);
  return { ok: true, log };
};

/* ---------- jq (a small subset) ---------- */
Sim.cmds.jq = (x, a) => {
  const [f, ops] = flags(a); const prog = (ops[0] || ".").replace(/^'|'$/g, ""); let data;
  const txt = ops[1] ? FS.read(x.h, Sim.resolvePath(x.f, ops[1])) : x.stdin;
  try { data = JSON.parse(txt || "null"); } catch (e) { x.error("jq: error (at <stdin>:1): Cannot parse input as JSON"); return 2; }
  const run = (v, p) => { if (p === "." || p === "") return [v]; const m = p.match(/^\.(\[\]|\[\d+\]|\[?"?[\w-]+"?\]?)(.*)$/); if (!m) { if (/^\.\[\]\|/.test(p)) return []; return [null]; } let t = m[1], next = []; if (t === "[]") next = Array.isArray(v) ? v : Object.values(v || {}); else if (/^\[\d+\]$/.test(t)) next = [Array.isArray(v) ? v[Number(t.slice(1, -1))] : null]; else next = [v == null ? null : v[t.replace(/[[\]"]/g, "")]]; const rest = m[2].replace(/^\s*\|\s*/, "."); return next.flatMap(n => (rest && rest !== "." ? run(n, rest.startsWith(".") ? rest : "." + rest) : [n])); };
  const parts = prog.split(/\s*\|\s*/); let vals = [data]; for (const p of parts) vals = vals.flatMap(v => (p === "length" ? [Array.isArray(v) || typeof v === "string" ? v.length : Object.keys(v || {}).length] : p === "keys" ? [Object.keys(v || {})] : run(v, p)));
  vals.forEach(v => x.print(f.r && typeof v === "string" ? v : JSON.stringify(v, null, f.c ? 0 : 2)));
  return 0;
};

/* ---------- Ansible ---------- */
const ANS = Sim.ansible = {};
ANS.cfg = (x) => { const t = FS.read(x.h, x.f.cwd + "/ansible.cfg") || FS.read(x.h, (x.f.env.HOME || "/home/dev") + "/.ansible.cfg") || ""; const ini = Parse.ini(t); return { hostKeyChecking: !(/^false$/i.test((ini.defaults || {}).host_key_checking || "") || /^false$/i.test(x.f.env.ANSIBLE_HOST_KEY_CHECKING || "")), inventory: (ini.defaults || {}).inventory, remoteUser: (ini.defaults || {}).remote_user }; };
ANS.hosts = (x, invPath, pattern) => {
  const t = FS.read(x.h, Sim.resolvePath(x.f, invPath)); if (t == null) return { err: `[WARNING]: Unable to parse ${invPath} as an inventory source\n[WARNING]: No inventory was parsed, only implicit localhost is available` };
  const inv = Parse.inventory(t); const all = {}; const groups = { all: [] };
  for (const [g, list] of Object.entries(inv.groups)) { groups[g] = []; for (const h of list) { all[h.name] = { name: h.name, vars: { ...(inv.vars.all || {}), ...(inv.vars[g] || {}), ...(all[h.name] ? all[h.name].vars : {}), ...h.vars }, groups: [...((all[h.name] || {}).groups || []), g] }; groups[g].push(h.name); } }
  groups.all = Object.keys(all);
  const names = String(pattern).split(/[,:]/).flatMap(p => groups[p] || (all[p] ? [p] : []));
  return { hosts: [...new Set(names)].map(n => all[n]), all };
};
ANS.connect = (x, host, cfg) => {
  const v = host.vars; const addr = v.ansible_host || host.name; const user = v.ansible_user || cfg.remoteUser || x.user;
  const key = v.ansible_ssh_private_key_file;
  const r = Sim.ssh.reach(x, addr, v.ansible_port); if (r.err) return { unreachable: `Failed to connect to the host via ssh: ${r.err}` };
  if (cfg.hostKeyChecking) { const kh = FS.read(x.h, Sim.knownHosts(x)) || ""; if (!kh.split("\n").some(l => l.split(" ")[0].split(",").some(n => n === addr || n === r.ip))) return { unreachable: "Failed to connect to the host via ssh: Host key verification failed." }; }
  const keys = Sim.ssh.localKeys(x, key); const dh = r.host;
  if (!Sim.ssh.allowed(dh, user, Sim.sshd.eff(dh)) || !Sim.ssh.keyAccepted(dh, user, keys)) return { unreachable: `Failed to connect to the host via ssh: ${user}@${addr}: Permission denied (publickey).` };
  return { host: dh, user };
};
ANS.render = (s, vars) => String(s).replace(/\{\{\s*([\w.]+)(?:\s*\|\s*default\(['"]?([^'")]*)['"]?\))?\s*\}\}/g, (m, k, def) => { const v = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), vars); return v === undefined ? (def ?? m) : v; });
// each module returns { changed, msg?, failed? } and changes the host directly
ANS.modules = {
  ping: () => ({ changed: false, data: { ping: "pong" } }),
  apt: (c, h, p, x) => {
    const names = [].concat(p.name || p.pkg || []).map(n => Sim.pkgAlias[n] || n); const state = p.state || "present"; let changed = false;
    if (p.update_cache && !names.length) return { changed: false };
    for (const n of names) { if (!Sim.pkgs[n] && !h.pkgs[n]) return { failed: true, msg: `No package matching '${n}' is available` }; if (state === "absent") { if (h.pkgs[n]) { delete h.pkgs[n]; Sim.pkgs[n] && Sim.pkgs[n].remove && Sim.pkgs[n].remove(x.w, h); changed = true; } } else if (!h.pkgs[n]) { E.pkg(x.w, h, n); changed = true; } }
    return { changed };
  },
  copy: (c, h, p, x, vars) => {
    const content = p.content != null ? ANS.render(p.content, vars) : p.src ? FS.read(x.h, Sim.resolvePath(x.f, p.src)) : null;
    if (content == null) return { failed: true, msg: `Could not find or access '${p.src}' on the Ansible Controller.` };
    const cur = FS.read(h, p.dest); const mode = p.mode ? parseInt(String(p.mode), 8) : undefined;
    const changed = cur !== content || (mode && FS.get(h, p.dest).m !== mode) || (p.owner && FS.get(h, p.dest).o !== p.owner);
    if (changed) { FS.write(h, p.dest, content, { o: p.owner || (cur != null ? FS.get(h, p.dest).o : "root"), m: mode }); Sim.onWrite && Sim.onWrite(x.w, h, p.dest); }
    return { changed: !!changed };
  },
  template: (c, h, p, x, vars) => { const src = FS.read(x.h, Sim.resolvePath(x.f, p.src)); if (src == null) return { failed: true, msg: `Could not find or access '${p.src}'` }; return ANS.modules.copy(c, h, { ...p, content: src, src: null }, x, vars); },
  file: (c, h, p) => {
    const path = p.path || p.dest, st = p.state || "file"; const mode = p.mode ? parseInt(String(p.mode), 8) : null; const n = FS.get(h, path);
    if (st === "absent") { if (!n) return { changed: false }; FS.rm(h, path); return { changed: true }; }
    if (st === "directory") { let ch = false; if (!n) { FS.mkdir(h, path, { o: p.owner || "root" }); ch = true; } const nn = FS.get(h, path); if (mode && nn.m !== mode) { nn.m = mode; ch = true; } if (p.owner && nn.o !== p.owner) { nn.o = p.owner; ch = true; } return { changed: ch }; }
    if (st === "touch") { if (!n) FS.write(h, path, "", { o: p.owner || "root" }); return { changed: true }; }
    if (!n) return { failed: true, msg: `file (${path}) is absent, cannot continue` };
    let ch = false; if (mode && n.m !== mode) { n.m = mode; ch = true; } if (p.owner && n.o !== p.owner) { n.o = p.owner; ch = true; } return { changed: ch };
  },
  service: (c, h, p, x) => {
    const name = Sim.svc(p.name); if (!Sim.systemd.read(h, name)) return { failed: true, msg: `Could not find the requested service ${name}: host` };
    const u = Sim.systemd.unit(h, name); let ch = false;
    if (p.daemon_reload) { const t = Sim.systemd.read(h, name).text; u.loaded = Sim.hash(t); u.loadedText = t; }
    if (p.enabled != null && !!u.enabled !== GHA.truthy(String(p.enabled))) { u.enabled = GHA.truthy(String(p.enabled)); ch = true; }
    const st = p.state;
    if (st === "started" && u.active !== "active") { const r = Sim.systemd.start(x.w, h, name); if (r.err) return { failed: true, msg: r.err }; ch = true; }
    if (st === "stopped" && u.active === "active") { Sim.systemd.stop(x.w, h, name); ch = true; }
    if (st === "restarted") { Sim.systemd.stop(x.w, h, name); const r = Sim.systemd.start(x.w, h, name); if (r.err) return { failed: true, msg: r.err }; ch = true; }
    if (st === "reloaded") { const rl = Sim.reloaders[name]; const r = rl ? rl(x.w, h) : {}; if (r && r.err) return { failed: true, msg: r.err }; ch = true; }
    return { changed: ch };
  },
  user: (c, h, p, x) => { const ex = h.users[p.name]; const gs = p.groups ? String(p.groups).split(",").map(s => s.trim()) : []; if (p.state === "absent") { if (!ex) return { changed: false }; delete h.users[p.name]; return { changed: true }; } if (!ex) { Sim.addUser(x.w, h, p.name, { groups: gs, shell: p.shell }); return { changed: true }; } const before = JSON.stringify(ex.groups); ex.groups = GHA.truthy(String(p.append || "false")) ? [...new Set([...ex.groups, ...gs])] : gs.length ? gs : ex.groups; return { changed: before !== JSON.stringify(ex.groups) }; },
  authorized_key: (c, h, p, x) => { const u = h.users[p.user]; if (!u) return { failed: true, msg: `Failed to lookup user ${p.user}` }; const key = String(p.key).trim(); const ak = FS.read(h, u.home + "/.ssh/authorized_keys") || ""; if (ak.includes(key.split(" ")[1])) return { changed: false }; E.authorize(x.w, h, p.user, key); return { changed: true }; },
  lineinfile: (c, h, p) => { const t = FS.read(h, p.path); if (t == null && !p.create) return { failed: true, msg: `Destination ${p.path} does not exist !` }; const lines = (t || "").split("\n"); const re = p.regexp ? new RegExp(p.regexp) : null; const i = re ? lines.findIndex(l => re.test(l)) : lines.indexOf(p.line); if (i >= 0 && lines[i] === p.line) return { changed: false }; if (i >= 0) lines[i] = p.line; else { if (lines[lines.length - 1] === "") lines.pop(); lines.push(p.line, ""); } FS.write(h, p.path, lines.join("\n")); return { changed: true }; },
  ufw: (c, h, p) => { let ch = false; if (p.rule) { const port = String(p.port || p.name || ""); const ports = Sim.ufwApps[p.name] || [port]; if (!h.ufw.rules.some(r => r.action === p.rule && r.ports.join() === ports.join())) { h.ufw.rules.push({ action: p.rule, ports, label: p.name || `${port}/${p.proto || "tcp"}`, from: p.from_ip || "any" }); ch = true; } } if (p.state === "enabled" && !h.ufw.on) { h.ufw.on = true; ch = true; } if (p.policy === "deny" && h.ufw.in !== "deny") { h.ufw.in = "deny"; ch = true; } return { changed: ch }; },
  command: (c, h, p, x, vars, user) => { const cmd = ANS.render(p.cmd || p._raw || "", vars); if (p.creates && FS.get(h, p.creates)) return { changed: false, msg: "skipped, since " + p.creates + " exists" }; const sub = Sim.ctx(x.w, { host: h.name, user, cwd: p.chdir || "/root", env: { HOME: "/root", PATH: "/usr/bin:/bin" } }); let code; try { code = Sim.runList(sub, Sim.parseLine(cmd)); } catch (e) { code = 2; } x.w.pending = null; const out = Sim.strip(Sim.joinOut(sub.outBuf)), err = Sim.strip(Sim.joinOut(sub.errBuf)); return code ? { failed: true, msg: "non-zero return code", stdout: out, stderr: err, rc: code } : { changed: true, stdout: out }; },
  debug: (c, h, p, x, vars) => ({ changed: false, msg: ANS.render(p.msg != null ? p.msg : `{{ ${p.var} }}`, vars), debug: true })
};
ANS.alias = { "ansible.builtin.apt": "apt", package: "apt", "ansible.builtin.package": "apt", "ansible.builtin.copy": "copy", "ansible.builtin.template": "template", "ansible.builtin.file": "file", "ansible.builtin.service": "service", systemd: "service", "ansible.builtin.systemd": "service", "ansible.builtin.user": "user", "ansible.posix.authorized_key": "authorized_key", "ansible.builtin.lineinfile": "lineinfile", "community.general.ufw": "ufw", shell: "command", "ansible.builtin.shell": "command", "ansible.builtin.command": "command", "ansible.builtin.debug": "debug", "ansible.builtin.ping": "ping" };
const ansLine = (title, ch = "*") => `${title} ${ch.repeat(Math.max(3, 78 - title.length))}`;
Sim.cmds.ansible = (x, a) => {
  const [f, ops] = flags(a, "i: m: a: u:"); const cfg = ANS.cfg(x); const inv = f.i || cfg.inventory || "/etc/ansible/hosts";
  if (!ops[0]) { x.error("usage: ansible [-h] [--version] [-i INVENTORY] [-m MODULE_NAME] [-a MODULE_ARGS] pattern"); return 1; }
  const H = ANS.hosts(x, inv, ops[0]); if (H.err) { x.error(H.err); return 1; } if (!H.hosts.length) { x.error(`[WARNING]: Could not match supplied host pattern, ignoring: ${ops[0]}`); return 0; }
  const mod = ANS.alias[f.m] || f.m || "command"; let code = 0;
  for (const host of H.hosts) {
    const c = ANS.connect(x, host, cfg);
    if (c.unreachable) { x.print(C.red(`${host.name} | UNREACHABLE! => {\n    "changed": false,\n    "msg": "${c.unreachable}",\n    "unreachable": true\n}`)); code = 4; continue; }
    const params = {}; if (mod === "command") params._raw = f.a || ""; else (f.a || "").match(/(\w+)=("[^"]*"|\S+)/g)?.forEach(kv => { const [k, ...v] = kv.split("="); params[k] = v.join("=").replace(/^"|"$/g, ""); });
    const r = ANS.modules[mod] ? ANS.modules[mod](null, c.host, params, x, { inventory_hostname: host.name, ...host.vars }, a.includes("-b") || a.includes("--become") ? "root" : c.user) : { failed: true, msg: `The module ${mod} was not found in configured module paths` };
    if (r.failed) { x.print(C.red(`${host.name} | FAILED! => {\n    "changed": false,\n    "msg": "${r.msg}"\n}`)); code = 2; }
    else x.print((r.changed ? C.yellow : C.green)(`${host.name} | ${r.changed ? "CHANGED" : "SUCCESS"} => {\n    "changed": ${!!r.changed},\n${mod === "ping" ? '    "ping": "pong"' : `    "stdout": ${JSON.stringify(r.stdout || r.msg || "")}`}\n}`));
  }
  return code;
};
Sim.cmds["ansible-playbook"] = (x, a) => {
  const [f, ops] = flags(a, "i: l: e:"); const cfg = ANS.cfg(x); const inv = f.i || cfg.inventory; const check = a.includes("--check") || a.includes("-C");
  const pb = ops[0]; const t = pb && FS.read(x.h, Sim.resolvePath(x.f, pb));
  if (t == null) { x.error(`ERROR! the playbook: ${pb} could not be found`); return 1; }
  if (!inv) { x.error("[WARNING]: No inventory was parsed, only implicit localhost is available\n" + C.dim("(pass one with -i inventory.ini)")); return 1; }
  const y = Parse.yaml(t); if (!y.ok) { x.error(`ERROR! We were unable to read either as JSON nor YAML, these are the errors we got from each:\nJSON: Expecting value: line 1 column 1 (char 0)\n\nSyntax Error while loading YAML.\n  ${y.error}\n\nThe error appears to be in '${Sim.resolvePath(x.f, pb)}': line ${y.line}`); return 4; }
  const plays = Array.isArray(y.value) ? y.value : null; if (!plays) { x.error("ERROR! A playbook must be a list of plays, got a dict instead"); return 4; }
  x.slow(); const recap = {}; let rc = 0;
  for (const play of plays) {
    const H = ANS.hosts(x, inv, play.hosts || "all"); if (H.err) { x.error(H.err); return 1; }
    x.print(`\n${ansLine(`PLAY [${play.name || play.hosts}]`)}`);
    const live = []; const vars = play.vars || {};
    x.print(`\n${ansLine("TASK [Gathering Facts]")}`);
    for (const host of H.hosts) { recap[host.name] = recap[host.name] || { ok: 0, changed: 0, unreachable: 0, failed: 0, skipped: 0 }; const c = ANS.connect(x, host, cfg); if (c.unreachable) { x.print(C.red(`fatal: [${host.name}]: UNREACHABLE! => {"changed": false, "msg": "${c.unreachable}", "unreachable": true}`)); recap[host.name].unreachable++; rc = 4; continue; } if (play.become && !(c.user === "root" || (c.host.users[c.user] || { groups: [] }).groups.includes("sudo"))) { x.print(C.red(`fatal: [${host.name}]: FAILED! => {"msg": "Missing sudo password"}`)); recap[host.name].failed++; rc = 2; continue; } x.print(C.green(`ok: [${host.name}]`)); recap[host.name].ok++; live.push({ host, c, notify: new Set() }); }
    const runTasks = (tasks, isHandler) => {
      for (const task of tasks || []) {
        const mk = Object.keys(task).find(k => !["name", "become", "notify", "when", "register", "loop", "with_items", "tags", "listen", "ignore_errors", "changed_when"].includes(k));
        const mod = ANS.alias[mk] || mk;
        x.print(`\n${ansLine(`${isHandler ? "RUNNING HANDLER" : "TASK"} [${task.name || mk}]`)}`);
        for (const L of live) {
          if (L.failed) continue;
          if (isHandler && !L.notify.has(task.name)) continue;
          const hv = { inventory_hostname: L.host.name, ansible_host: L.host.vars.ansible_host || L.host.name, ...vars, ...L.host.vars };
          const items = task.loop || task.with_items ? [].concat(task.loop || task.with_items) : [null];
          let anyCh = false, failed = null;
          for (const it of items) {
            const iv = { ...hv, item: it };
            let params = task[mk]; if (typeof params === "string") params = mod === "command" || mod === "debug" ? { _raw: params, cmd: params } : Object.fromEntries((params.match(/(\w+)=("[^"]*"|\S+)/g) || []).map(kv => { const [k, ...v] = kv.split("="); return [k, v.join("=").replace(/^"|"$/g, "")]; }));
            params = JSON.parse(ANS.render(JSON.stringify(params || {}), iv)); if (params.key && /lookup\(/.test(params.key)) { const m = params.key.match(/lookup\(['"]file['"],\s*['"]([^'"]+)['"]\)/); if (m) params.key = (FS.read(x.h, m[1].replace(/^~/, x.f.env.HOME || "/home/dev")) || "").trim(); }
            if (!ANS.modules[mod]) { failed = `couldn't resolve module/action '${mk}'. This often indicates a misspelling, missing collection, or incorrect module path.`; break; }
            if (check && mod !== "debug" && mod !== "ping") { const snap = JSON.stringify(L.c.host.fs).length + JSON.stringify(L.c.host.pkgs) + JSON.stringify(L.c.host.units); const clone = JSON.parse(JSON.stringify(L.c.host)); const r = ANS.modules[mod](null, clone, params, x, iv, play.become || task.become ? "root" : L.c.user); if (r.changed) anyCh = true; if (r.failed) failed = r.msg; continue; }
            const r = ANS.modules[mod](null, L.c.host, params, x, iv, play.become || task.become ? "root" : L.c.user);
            if (r.debug) x.print(C.green(`ok: [${L.host.name}] => {\n    "msg": ${JSON.stringify(r.msg)}\n}`));
            if (r.failed) { failed = r.msg + (r.stderr ? ` (stderr: ${r.stderr})` : ""); break; }
            if (r.changed && task.changed_when !== false) anyCh = true;
          }
          if (failed) { if (task.ignore_errors) { x.print(C.red(`fatal: [${L.host.name}]: FAILED! => {"changed": false, "msg": "${failed}"}`) + C.cyan("\n...ignoring")); continue; } x.print(C.red(`fatal: [${L.host.name}]: FAILED! => {"changed": false, "msg": "${failed}"}`)); recap[L.host.name].failed++; L.failed = true; rc = 2; continue; }
          if (mod !== "debug") x.print(anyCh ? C.yellow(`changed: [${L.host.name}]`) : C.green(`ok: [${L.host.name}]`));
          recap[L.host.name][anyCh ? "changed" : "ok"]++;
          if (anyCh && task.notify) [].concat(task.notify).forEach(n => L.notify.add(n));
        }
      }
    };
    runTasks(play.tasks, false);
    if (play.handlers && live.some(L => L.notify.size)) runTasks(play.handlers, true);
  }
  x.print(`\n${ansLine("PLAY RECAP")}\n` + Object.entries(recap).map(([n, r]) => `${(r.failed || r.unreachable ? C.red : r.changed ? C.yellow : C.green)(n.padEnd(26))} : ${C.green("ok=" + (r.ok + r.changed))}    ${r.changed ? C.yellow("changed=" + r.changed) : "changed=0"}    unreachable=${r.unreachable}    failed=${r.failed}    skipped=${r.skipped}    rescued=0    ignored=0`).join("\n"));
  Sim.tick(x.w, 2);
  return rc;
};
Sim.mapIdCloud = Sim.mapId; Sim.mapId = (w, h) => (h && h.kind === "lb" ? "lb:" + h.name : Sim.mapIdCloud(w, h));
