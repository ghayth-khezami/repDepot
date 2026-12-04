# From an empty PC to the presentation — step-by-step guide (local version)

Everything runs **on your PC** (no Azure, no AWS). Follow the phases in order. Each step says
**what to do**, **what you should see** (✅) and **what to capture** (📸). If something red appears
that is not described here, copy it and send it to Claude before going further.

| Phase | What | Time |
|---|---|---|
| 0 | Free disk space (≥ 25 GB) | 20 min |
| 1 | Install WSL, Docker Desktop, Terraform, Helm | 30 min (+1 reboot) |
| 2 | Turn on Kubernetes in Docker Desktop | 10 min |
| 3 | Deploy with one command | 25 min the first time |
| 4 | Check that everything works + demo data | 15 min |
| 5 | Capture the evidence (screenshots) | 20 min |
| 6 | Prepare the presentation and rehearse | 1–2 h |
| 7 | Presentation day | 15 min before |
| 8 | After the presentation: give your disk space back | 5 min |

---

## Phase 0 — Free disk space (you need **25 GB free** on C:)

Docker Desktop, Kubernetes, the images and Prometheus take about 15–20 GB. Check what you have
(PowerShell):

```powershell
"{0:N1} GB free" -f ((Get-PSDrive C).Free / 1GB)
```

To free space, in this order (check again after each one):

1. **Windows cleanup**: Start → type `cleanmgr` → C: → **Clean up system files** → tick everything
   (Windows Update Cleanup, Temporary files, Recycle Bin…) → OK.
2. **Settings → System → Storage → Temporary files** → select all → Remove.
3. **pnpm cache** (can be several GB): in the project folder `pnpm store prune`.
4. **Old `node_modules`** of projects you don't work on: `npx npkill` (arrows to move, Space to
   delete a folder, Q to quit). ⚠️ Don't delete the ones of `repDepot`.
5. **Downloads** folder: delete old installers / videos.
6. **OneDrive**: right-click big folders you don't need offline → **Free up space**.
7. **Apps** you don't use: Settings → Apps → Installed apps → sort by size.

✅ `25 GB free` or more.

---

## Phase 1 — Install the tools

### 1.1 WSL 2 (needed by Docker Desktop)

Open **PowerShell as administrator** (Start → type `PowerShell` → right-click → Run as administrator):

```powershell
wsl --install --no-distribution
```

✅ « The requested operation is successful » → **restart the PC**.

### 1.2 Memory limit for Docker (so your PC stays usable)

In a normal PowerShell:

```powershell
@"
[wsl2]
memory=6GB
processors=4
swap=4GB
"@ | Set-Content -Encoding ascii "$env:USERPROFILE\.wslconfig"
```

### 1.3 Docker Desktop, Terraform, Helm

In PowerShell (normal is fine; accept the prompts):

```powershell
winget install -e --id Docker.DockerDesktop
winget install -e --id Hashicorp.Terraform
winget install -e --id Helm.Helm
```

Then start **Docker Desktop** (Start menu), accept the terms, skip the sign-in (« Continue without
signing in »), keep « Use WSL 2 ». Wait for **Engine running** (bottom left, green).

Close PowerShell, open a **new** one and check:

```powershell
docker version --format "{{.Server.Version}}"
terraform version
helm version --short
kubectl version --client
```

✅ Four versions are printed (kubectl comes with Docker Desktop).

---

## Phase 2 — Kubernetes in Docker Desktop

Docker Desktop → ⚙️ **Settings** → **Kubernetes** → tick **Enable Kubernetes** → if asked for the
cluster type choose **kubeadm** (single node) → **Apply & restart** → **Install**.
Wait 3–5 minutes until the Kubernetes icon (bottom left) is **green**.

```powershell
kubectl config use-context docker-desktop
kubectl get nodes
```

✅ `docker-desktop   Ready   control-plane …`
📸 Screenshot of Docker Desktop with « Kubernetes running » and of `kubectl get nodes`.

---

## Phase 3 — Deploy (one command)

Close other heavy apps (Chrome tabs, games) during the first build. In PowerShell:

```powershell
cd "C:\Users\EYA\OneDrive\Bureau\depot\repDepot\infra"
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

What happens:

1. **Checking the tools** → every line `OK`.
2. **Building the images** (10–15 min the first time): Docker builds `bebedepot/api`,
   `bebedepot/web`, `bebedepot/admin`. Lots of text scrolls: normal.
3. **Terraform**: downloads its providers, shows the **plan** (« Plan: 9 to add ») and asks
   *Do you want to perform these actions?* → type **yes**. It then installs Traefik,
   metrics-server, the monitoring stack (the longest, ~5 min) and the app.

✅ It ends with **Ready!** and the 4 addresses with the passwords.
📸 Screenshot of the Terraform plan summary and of the final « Ready! » block.

| If you see | Do |
|---|---|
| `docker not found` / `terraform not found` | open a **new** PowerShell window (Phase 1) |
| `Kubernetes is not enabled` / `not ready` | Phase 2, wait for the green icon |
| a build error (red lines in « Building the images ») | run the command again; if it fails twice, send the red lines |
| `context deadline exceeded` / `timed out waiting` during Terraform | your PC was slow: run the command again (it continues) |
| `ErrImageNeverPull` in `kubectl get pods -n bebedepot` | Kubernetes was created in « kind » mode: Settings → Kubernetes → Reset, choose **kubeadm** |

---

## Phase 4 — Check that everything works

| Open | ✅ Expected |
|---|---|
| <http://api.localhost/health> | `{"ok":true,…}` |
| <http://shop.localhost> | the shop home page |
| <http://admin.localhost> | backoffice login → e-mail + password printed by deploy.ps1 → then the 1801 code |
| <http://grafana.localhost> | Grafana login → `admin` + the Grafana password |

Forgot a password? `cd terraform` then `terraform output -raw admin_password` /
`terraform output -raw grafana_password`.

**Create demo data** in the backoffice (it is a new, empty database): 2–3 categories, a déposant with
a contract and 3–4 products, mark one sold, create an order. This also creates traffic for Grafana.

Then in PowerShell:

```powershell
kubectl get pods -A
kubectl get pods,svc,ingress,pvc,hpa -n bebedepot
helm list -A
kubectl top pods -n bebedepot
```

✅ Every pod `Running` (or `Completed`), `helm list` shows **bebedepot**, **kube-prometheus-stack**,
**traefik**, **metrics-server**.

---

## Phase 5 — Evidence (📸 checklist for the report / slides)

- [ ] Docker Desktop: Engine running + Kubernetes running; `kubectl get nodes`
- [ ] **Terraform**: the plan summary; then run `terraform plan -var image_tag=<the tag shown by deploy.ps1>` in `infra\terraform` → « No changes » (infrastructure = code)
- [ ] **Kubernetes**: `kubectl get pods -A`; `kubectl get pods,svc,ingress,pvc,hpa -n bebedepot`
- [ ] **Helm**: `helm list -A`; `helm history bebedepot -n bebedepot`
- [ ] **The app**: shop, backoffice (logged in, with your data), `/health`
- [ ] **Grafana**: « Bébé Dépôt — Application » with traffic; « Kubernetes / Compute Resources / Namespace (Pods) » for `bebedepot`
- [ ] **Prometheus**: Grafana → **Explore** → query `up` → all series at 1
- [ ] **Alerts**: Grafana → **Alerting → Alert rules** → the 6 `BebeDepot…` rules
- [ ] The 3 demos below (self-healing, autoscaling, alert firing)

---

## Phase 6 — The presentation (10–15 minutes)

### Plan (one slide per point)

1. **The project** (1 min): Bébé Dépôt — dépôt-vente shop: API NestJS + PostgreSQL, shop Next.js, backoffice React.
2. **Goal** (1 min): deploy it automatically and reproducibly on Kubernetes, with monitoring — locally.
3. **Architecture** (2 min): the diagram of `infra/README.md`.
4. **Docker** (1 min): 3 Dockerfiles (multi-stage for the shop and backoffice), images built locally.
5. **Terraform** (2 min): providers helm/kubernetes/random, 4 Helm releases, generated passwords, `plan` / `apply` / `destroy`, the state.
6. **Kubernetes + Helm** (2 min): our chart: StatefulSet + volume for PostgreSQL, API with migration init container and health probes, HPA on the shop, Ingress, Secret/ConfigMap, post-install job creating the admin.
7. **Monitoring** (2 min): `/metrics` in the API (prom-client: counters, histograms), ServiceMonitor, the dashboard, the 6 alerts.
8. **Live demo** (3–4 min): the demos below.
9. **Limits and next steps** (1 min): see below.

### The live demos (rehearse them!)

**Demo 1 — Self-healing**
```powershell
kubectl get pods -n bebedepot
kubectl delete pod -n bebedepot -l app.kubernetes.io/name=api
kubectl get pods -n bebedepot -w          # a new api pod appears, then Running (Ctrl+C to stop)
```
Say: « I asked Kubernetes for 1 API pod. I deleted it: Kubernetes recreated it by itself. »

**Demo 2 — Autoscaling**
```powershell
kubectl get hpa -n bebedepot
kubectl run load --rm -it --image=busybox --restart=Never -- sh -c "while true; do wget -q -O- http://bebedepot-web.bebedepot >/dev/null; done"
```
In a **second** PowerShell window: `kubectl get hpa,pods -n bebedepot -w` → after 1–3 minutes the
shop goes from 1 to 2–3 pods. Ctrl+C in the first window stops the load; the extra pods leave after
~5 minutes. Grafana panel « Pods de la boutique (autoscaling) » shows it too.

**Demo 3 — Monitoring and an alert**
```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=0
```
Grafana dashboard: « API en ligne » turns red; after ~2–3 minutes **Alerting → Alert rules** shows
`BebeDepotApiDown` **Firing**. Then:
```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=1
```

**Bonus — Helm history / rollback**
```powershell
helm history bebedepot -n bebedepot
helm rollback bebedepot 1 -n bebedepot
```

### Questions the teacher may ask

| Question | Answer |
|---|---|
| Why Docker Desktop's Kubernetes? | A real, certified Kubernetes on one PC, free, with `kubectl` and Helm exactly like on a server; it publishes services on `localhost`. |
| What does Terraform do if Kubernetes already exists? | Terraform manages everything **inside** the cluster as code: the ingress controller, metrics-server, the monitoring stack, the app release and its passwords. `plan` shows the difference with the code, `apply` makes the cluster match it, `destroy` removes it. The state file remembers what Terraform created. |
| Why Helm? | One versioned package for the app (templates + `values.yaml`), `upgrade` / `history` / `rollback`, and reuse of community charts (Traefik, Prometheus). |
| Why not Ansible? | Ansible configures **servers** (over SSH). Locally the "server" is your PC, already prepared by Docker Desktop; Terraform + one script cover the automation. The teacher allowed using only some of the tools. (A first version targeted a cloud server with Ansible — it is in the git history.) |
| How are secrets handled? | Generated by Terraform (`random_password`), stored only in the Terraform state (ignored by git), passed with `set_sensitive` and stored in a Kubernetes Secret. |
| What does Prometheus measure? | Counters (number of requests), histograms (response times → p50/p95/p99), gauges (memory, connections). The API exposes them with prom-client on an internal port; a ServiceMonitor tells Prometheus to scrape them every 30 s. |
| How do alerts work? | PrometheusRule = PromQL conditions with a duration (e.g. API absent for 2 min). Prometheus evaluates them, Alertmanager would notify (e-mail, Slack), Grafana shows them. |
| What if a pod crashes? The PC restarts? | Kubernetes restarts the pod (liveness/readiness probes). Data is on persistent volumes, so it survives restarts of Docker Desktop. |
| Limits? | One node (no high availability), HTTP only, images built locally. |

### Last slide — next steps

A cloud cluster with several nodes (AKS/EKS) · CI/CD (GitHub Actions) building images to a registry ·
HTTPS with cert-manager (already supported by the chart) · Alertmanager notifications · automatic
database backups · Terraform remote state.

---

## Phase 7 — Presentation day

**15 minutes before**: start Docker Desktop, wait for Engine running + Kubernetes green, then:

```powershell
kubectl get pods -A
```

✅ Everything `Running`. Open the 4 addresses + Grafana in browser tabs, log in, and keep two
PowerShell windows ready for the demos. Keep your screenshots ready in case something fails.

---

## Phase 8 — After the presentation

```powershell
cd "C:\Users\EYA\OneDrive\Bureau\depot\repDepot\infra\terraform"
terraform destroy -var image_tag=x          # type: yes — removes the app and monitoring from Kubernetes
docker system prune -a                      # deletes the images (frees several GB)
```

To get all the space back: Docker Desktop → Settings → Kubernetes → untick Enable Kubernetes,
or uninstall Docker Desktop (Settings → Apps).
