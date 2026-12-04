# Presentation script — what to say, what to show, which file

Duration: **15 minutes**. Follow the parts in order. « 🗣 » = what you say, « 👀 » = what you show.

---

## 0. Understand what we did (read this once, it's your story)

**The app.** Bébé Dépôt has 3 parts: an **API** (NestJS + PostgreSQL database), a **boutique** (Next.js
website) and a **backoffice** (React). Before, it was installed by hand on a server, with no monitoring.

**What we built.** One command (`infra\deploy.ps1`) that:

1. **Docker** — builds 3 *images* (one per part of the app) from 3 `Dockerfile`s.
2. **Terraform** — reads `infra\terraform\main.tf` and installs into **Kubernetes**, in order:
   - **Traefik**: the entrance door; sends `shop.localhost` → boutique, `admin.localhost` → backoffice,
     `api.localhost` → API, `grafana.localhost` → Grafana;
   - **metrics-server**: measures the CPU of the pods (needed for autoscaling);
   - **kube-prometheus-stack**: **Prometheus** (collects metrics) + **Grafana** (dashboards) + Alertmanager;
   - **our app**, packaged with **Helm** (`infra\helm\bebedepot`), with passwords Terraform generates.
3. **Kubernetes** runs everything inside **Docker Desktop** on the PC, restarts what crashes, adds boutique
   pods when it is busy, and keeps the database on a disk (volume).
4. **Prometheus** reads the API's metrics every 30 s (`server\src\common\metrics.ts`), checks 6 **alert rules**;
   **Grafana** shows the « Bébé Dépôt — Application » dashboard.

**Words to know**

| Word | Meaning |
|---|---|
| **Image** | A packaged app (code + everything it needs), built from a Dockerfile |
| **Container / Pod** | A running copy of an image. A pod = 1 or more containers in Kubernetes |
| **Deployment** | Tells Kubernetes « keep N pods of this image running » |
| **StatefulSet** | Same, for a database: fixed name + its own disk |
| **Service** | A stable internal address for pods (e.g. `bebedepot-api`) |
| **Ingress** | Routes web addresses (shop.localhost…) to services |
| **Namespace** | A folder in the cluster: `bebedepot` (our app), `monitoring` |
| **Volume (PVC)** | A disk for a pod: data survives restarts |
| **HPA** | Horizontal Pod Autoscaler: more pods when CPU > 70 % |
| **Helm chart** | A package of Kubernetes files with settings (`values.yaml`) |
| **Helm release** | A chart installed in the cluster (we have 4) |
| **Terraform state** | The file where Terraform remembers what it created |
| **Metric** | A number measured over time (requests/s, response time, memory) |
| **ServiceMonitor** | Tells Prometheus « read the metrics of this service » |

---

## 1. Before the teacher arrives (15 minutes before)

1. Start **Docker Desktop** → wait for **Engine running** and **Kubernetes running** (green, bottom left).
2. Open **PowerShell** (two windows), go to the project:
   ```powershell
   cd "C:\Users\EYA\OneDrive\Bureau\depot\repDepot\infra"
   kubectl get pods -A
   ```
   ✅ Everything `Running`.
3. Open **Chrome** with 5 tabs, logged in:
   `http://shop.localhost` · `http://admin.localhost` · `http://api.localhost/health` ·
   `http://grafana.localhost` (Dashboards → **Bébé Dépôt — Application**) · the **presentation**.
4. Open **VS Code** with these files already open as tabs (in this order):
   1. `server/Dockerfile`
   2. `web/Dockerfile`
   3. `infra/deploy.ps1`
   4. `infra/terraform/main.tf`
   5. `infra/helm/bebedepot/values.yaml`
   6. `infra/helm/bebedepot/templates/api.yaml`
   7. `infra/helm/bebedepot/templates/monitoring.yaml`
   8. `server/src/common/metrics.ts`
5. Put the presentation in **Present** mode, slide 1.

---

## 2. The script, slide by slide

### Slides 1–3 · Introduction (2 min)

🗣 « My project is Bébé Dépôt, a real web app for a dépôt-vente shop: an API with a PostgreSQL database,
a public boutique and a backoffice. Before, it was installed by hand. My goal: deploy everything with one
command, reproducible, resilient and monitored — locally on my PC. »

👀 Slides only.

### Slide 4 · Architecture (1 min)

🗣 « One command, deploy.ps1, builds 3 Docker images, then Terraform installs everything into Kubernetes,
which runs in Docker Desktop. Traefik receives the browser requests. My app is in the namespace bebedepot,
the monitoring in the namespace monitoring: Prometheus reads my API's metrics, Grafana shows them. »

👀 Point at each box of the diagram.

### Slide 5 · The tools (1 min)

🗣 Read the table: one tool per job. « I didn't use Ansible: it configures remote servers over SSH, and my
target is my own PC, already prepared by Docker Desktop. The teacher allowed using only some of the tools. »

### Slide 6 · Docker (1 min) → switch to VS Code

👀 `server/Dockerfile`, then `web/Dockerfile`.

🗣 « Each part has its Dockerfile. The boutique uses a multi-stage build: one stage to build, a small one
to run, as a non-root user. »

👀 In PowerShell:
```powershell
docker images | findstr bebedepot
```
🗣 « Here are my 3 images. The tag is the git commit, so every version of the code gives a new image. »

### Slide 7 · Terraform (2 min) → VS Code

👀 `infra/deploy.ps1` (scroll: checks → docker build → terraform apply).

🗣 « deploy.ps1 is the one command: it checks the tools, builds the images, then runs Terraform. »

👀 `infra/terraform/main.tf`: show `random_password`, then the 4 `helm_release` blocks
(traefik, metrics_server, monitoring, bebedepot), and `set_sensitive`.

🗣 « Terraform describes everything installed in the cluster. It generates the passwords: they are never
typed and never in git. set_sensitive hides them even from terraform plan. depends_on gives the order. »

👀 In PowerShell:
```powershell
cd terraform
terraform state list
terraform output urls
$tag = (kubectl get deploy bebedepot-api -n bebedepot -o jsonpath="{.spec.template.spec.containers[0].image}").Split(':')[1]
terraform plan -var image_tag=$tag
cd ..
```
🗣 « The state lists what Terraform created. terraform plan says **No changes**: the cluster is exactly
what the code describes — that's infrastructure as code. »

### Slide 8 · Helm (2 min) → VS Code

👀 `infra/helm/bebedepot/values.yaml` (domain, images, resources, autoscaling 1→3).

🗣 « My Helm chart packages the app. values.yaml holds the settings. »

👀 `infra/helm/bebedepot/templates/api.yaml`: the 2 `initContainers` (wait-for-postgres, migrate), the
`readinessProbe` / `livenessProbe`, the volume `uploads`.

🗣 « The API waits for the database, applies the migrations, and Kubernetes checks /health: if it stops
answering, it restarts it. »

👀 In PowerShell:
```powershell
helm list -A
helm history bebedepot -n bebedepot
kubectl get pods,svc,ingress,pvc,hpa -n bebedepot
```
🗣 « 4 Helm releases. The history allows a rollback. Here are my pods, services, the ingress with the
3 addresses, the 2 disks, and the autoscaler. »

### Slide 9 · What Kubernetes brings (30 s)

🗣 Read the 4 cards — you'll prove them in the demo.

### Slides 10–11 · Monitoring and alerts (2 min) → VS Code then Grafana

👀 `server/src/common/metrics.ts`: the **Histogram** `http_request_duration_seconds` and the **Counter**
`http_requests_total`, and `startMetricsServer` (separate port 9464).

🗣 « The API counts every request and measures its duration, with prom-client. The metrics are on an internal
port, not public. »

👀 `infra/helm/bebedepot/templates/monitoring.yaml`: the `ServiceMonitor`, then the `PrometheusRule`
(BebeDepotApiDown…).

🗣 « The ServiceMonitor tells Prometheus to read them every 30 seconds. The alert rules are code too. »

👀 **Grafana** tab: the « Bébé Dépôt — Application » dashboard (API en ligne, requests/s, errors,
response time p50/p95/p99, memory, PostgreSQL, pods).

👀 Grafana → **Explore** → type `up{namespace="bebedepot"}` → Run query → both at 1.
🗣 « Prometheus reads my API and my database: up equals 1. »

👀 Grafana → **Alerting → Alert rules** → the 6 BebeDepot rules.

### Slide 12 · Live demo (4 min) → PowerShell + Grafana

**Demo 1 — self-healing**
```powershell
kubectl get pods -n bebedepot
kubectl delete pod -n bebedepot -l app.kubernetes.io/name=api
kubectl get pods -n bebedepot -w
```
🗣 « I deleted the API pod. Kubernetes sees 0 instead of 1 and creates a new one. » (Ctrl+C when Running.)

**Demo 2 — autoscaling** (window 1):
```powershell
kubectl run load --rm -it --image=busybox --restart=Never -- sh -c "while true; do wget -q -O- http://bebedepot-web.bebedepot >/dev/null; done"
```
(window 2):
```powershell
kubectl get hpa,pods -n bebedepot -w
```
🗣 « I send continuous traffic to the boutique. When CPU passes 70 %, the autoscaler adds pods: 1 → 2 → 3. »
(Takes 1–3 min. Ctrl+C in window 1 to stop the load. Continue talking meanwhile.)

**Demo 3 — an alert**
```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=0
```
👀 Grafana dashboard: « API en ligne » turns red. After ~2–3 min: **Alerting → Alert rules** →
`BebeDepotApiDown` = **Firing**.
🗣 « The API is gone: the dashboard shows it and the alert fires. In production Alertmanager would send an e-mail. »
```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=1
```

### Slides 13–16 · Results, security, limits, questions (2 min)

🗣 Slide 13: « Everything runs. » Slide 14: « No secret in git, generated passwords, internal metrics. »
Slide 15: « Limits: one node, HTTP only, images built locally. Next: a cloud cluster, CI/CD, HTTPS. »
Slide 16: « Thank you — questions? »

---

## 3. Every file we created or changed (if the teacher asks « what did you write? »)

| File | Tool | What it does |
|---|---|---|
| `server/Dockerfile` | Docker | API image (Node 20, Prisma, ports 3000 + 9464) |
| `web/Dockerfile` + `web/.dockerignore` | Docker | Boutique image, multi-stage, non-root |
| `client/Dockerfile` + `client/nginx.conf` | Docker | Backoffice image: Vite build served by nginx |
| `infra/deploy.ps1` | — | The one command: checks → build images → terraform apply |
| `infra/terraform/versions.tf` | Terraform | Providers helm, kubernetes, random; cluster « docker-desktop » |
| `infra/terraform/variables.tf` | Terraform | Settings: image tag, domain, admin e-mail, chart versions |
| `infra/terraform/main.tf` | Terraform | 5 passwords + 4 Helm releases |
| `infra/terraform/outputs.tf` | Terraform | URLs and passwords |
| `infra/terraform/values/*.tftpl` | Terraform → Helm | Values given to our chart and to the monitoring chart |
| `infra/helm/bebedepot/Chart.yaml`, `values.yaml` | Helm | The chart and its default settings |
| `infra/helm/bebedepot/templates/postgres.yaml` | Kubernetes | StatefulSet + volume + postgres-exporter |
| `infra/helm/bebedepot/templates/api.yaml` | Kubernetes | API Deployment (init containers, probes), volume, Service |
| `infra/helm/bebedepot/templates/web.yaml` | Kubernetes | Boutique Deployment + Service + HPA |
| `infra/helm/bebedepot/templates/admin.yaml` | Kubernetes | Backoffice Deployment + Service |
| `infra/helm/bebedepot/templates/ingress.yaml` | Kubernetes | shop/admin/api.localhost routing |
| `infra/helm/bebedepot/templates/secret.yaml`, `configmap.yaml` | Kubernetes | Passwords / settings |
| `infra/helm/bebedepot/templates/admin-job.yaml` | Kubernetes | Job that creates the admin account |
| `infra/helm/bebedepot/templates/monitoring.yaml` | Prometheus | ServiceMonitors, 6 alert rules, dashboard |
| `infra/helm/bebedepot/files/grafana-dashboard.json` | Grafana | The « Bébé Dépôt — Application » dashboard |
| `server/src/common/metrics.ts` (+ 2 lines in `server/src/main.ts`) | Prometheus | The API's metrics |
| `server/scripts/create-admin.js` | — | Creates the admin account in a new database |

---

## 4. Likely questions — short answers

| Question | Answer |
|---|---|
| What is Terraform for, if Docker Desktop already gives Kubernetes? | Terraform manages what's **inside** the cluster as code: ingress, monitoring, the app, the passwords. `plan` compares code and cluster, `apply` makes them equal, `destroy` removes all. |
| Terraform vs Helm? | Helm packages **one** application (templates + values). Terraform orchestrates **several** Helm releases, their order and their passwords. |
| Why Helm? | One versioned package: `upgrade`, `history`, `rollback`; and reuse of community charts. |
| Where are the passwords? | Generated by Terraform (`random_password`), stored in the Terraform state (ignored by git), given to the pods as a Kubernetes Secret. |
| What does Prometheus measure? | Counters (requests), histograms (response times → percentiles), gauges (memory). |
| How do alerts work? | A PromQL condition + a duration, in a PrometheusRule. Prometheus evaluates, Alertmanager notifies, Grafana shows. |
| What if a pod crashes? | Kubernetes recreates it (Deployment) and restarts it if /health stops answering (liveness probe). |
| What if the PC restarts? | Start Docker Desktop: everything comes back, the data is on volumes. |
| Limits? | One node (no high availability), HTTP only, images built locally. |
| Next steps? | A cloud cluster (AKS/EKS), CI/CD with GitHub Actions + registry, HTTPS (cert-manager), e-mail alerts, backups. |

---

## 5. If something goes wrong during the presentation

| Problem | Do |
|---|---|
| A site doesn't open | `kubectl get pods -A` → wait until `Running`; Docker Desktop must show Kubernetes green |
| A pod is not Running | `kubectl logs -n bebedepot <pod-name>` and show it calmly: « this is how I debug » |
| Autoscaling is slow | keep talking; show `kubectl get hpa -n bebedepot` (the CPU %) |
| Total failure | show the screenshots of slide 13 |
| Everything to reinstall | `powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -Yes` (≈ 5 min with the cache) |
