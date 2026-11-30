# Deploying Bébé Dépôt with Terraform, Ansible, Kubernetes, Helm, Prometheus and Grafana

This folder deploys the whole application (API, shop website, backoffice, database) on a **new demo
server on Azure**, running **Kubernetes**, with **monitoring**. The live site (bebedepot.tn on the
OVH VPS) is not touched.

## 1. How it fits together

```mermaid
flowchart LR
    you["You<br/>(Azure Cloud Shell)"] -->|1. terraform apply| tf["Terraform"]
    tf -->|creates| vm["Azure VM<br/>Ubuntu 24.04 · 2 vCPU · 4 GB"]
    tf -->|writes inventory.ini| ans["Ansible"]
    you -->|2. ansible-playbook site.yml| ans
    ans -->|installs & configures| vm
    subgraph vm2 ["Kubernetes (k3s) on the VM"]
        traefik["Traefik ingress<br/>+ HTTPS (cert-manager)"]
        subgraph app ["namespace bebedepot (Helm chart)"]
            web["Boutique<br/>Next.js"] --> api
            admin["Backoffice<br/>nginx + React"]
            api["API<br/>NestJS"] --> db[("PostgreSQL")]
        end
        subgraph mon ["namespace monitoring (Helm chart)"]
            prom["Prometheus"] --> graf["Grafana"]
            prom --> am["Alertmanager"]
        end
        traefik --> web & admin & api & graf
        prom -. "scrapes /metrics" .-> api & db
    end
    vm --- vm2
```

| Tool | What it does here | Files |
|---|---|---|
| **Terraform** | Creates the cloud server: resource group, network, firewall (only ports 22/80/443), public IP, Ubuntu VM with your SSH key. Writes the Ansible inventory. | `terraform/` |
| **Ansible** | Configures the server in one command: updates, swap, fail2ban, Docker, **k3s** (Kubernetes), Helm, cert-manager, monitoring, then builds the app images and deploys the chart. Running it again is safe (idempotent). | `ansible/` |
| **Kubernetes (k3s)** | Runs the app in containers, restarts crashed pods, scales the shop with CPU (HPA), stores data on persistent volumes. | — |
| **Helm** | `helm/bebedepot` packages the app: PostgreSQL (StatefulSet + volume), API (migrations before start, health probes), shop (autoscaling), backoffice, Ingress (HTTPS), secrets, plus the monitoring pieces. Also installs cert-manager and kube-prometheus-stack. | `helm/bebedepot/` |
| **Prometheus** | Collects metrics every 30 s: the API (requests, errors, response time, memory), PostgreSQL, every pod and the server. Alert rules: API down, >5 % errors, slow API, pods restarting, database down, disk almost full. | `helm/bebedepot/templates/monitoring.yaml` |
| **Grafana** | Dashboards. The **« Bébé Dépôt — Application »** dashboard is installed automatically, next to the standard Kubernetes ones. | `helm/bebedepot/files/grafana-dashboard.json` |

Addresses use the free wildcard DNS **sslip.io**, so no domain is needed: for a server with IP
`20.19.1.7` the app answers on `https://shop.20-19-1-7.sslip.io`, `https://admin.…`, `https://api.…`
and `https://grafana.…`, with real Let's Encrypt certificates.

## 2. Before you start (once)

1. **Azure for Students** — go to <https://azure.microsoft.com/free/students>, sign in with your
   **university e-mail**. You get $100 of credit, no bank card. (The demo server costs about
   $1 per day while it is running.)
2. **Push your latest code to GitHub** — the deployment builds the code of the commit you cloned.
3. **A GitHub token** (your repository is private) — GitHub → Settings → Developer settings →
   Personal access tokens → *Fine-grained* → only your repository, permission *Contents: Read-only*.

Everything else runs in **Azure Cloud Shell**: a terminal in your browser that is already logged in
to Azure and already has Terraform, kubectl and Helm. Nothing to install on your PC.

## 3. Deploy, step by step

Open <https://shell.azure.com> and choose **Bash**.

### 3.1 Get the code and an SSH key

```bash
# SSH key: lets Ansible (and you) log into the server without a password. Press Enter 3 times.
ssh-keygen -t ed25519

# Your code (paste the token when asked for the password)
git clone https://github.com/<your-user>/<your-repo>.git repDepot
cd repDepot/infra

# Ansible: check it is there, otherwise install it (takes ~1 minute)
ansible-playbook --version || pip install --user ansible-core
```

### 3.2 Terraform: create the server (≈ 3 minutes)

```bash
cd terraform
export ARM_SUBSCRIPTION_ID=$(az account show --query id -o tsv)
cp terraform.tfvars.example terraform.tfvars   # optional: change the region or size
terraform init        # downloads the Azure provider
terraform plan        # shows what will be created (read it!)
terraform apply       # type « yes »
```

At the end Terraform prints the server IP, the SSH command and the future URLs, and it writes
`../ansible/inventory.ini` for Ansible.

### 3.3 Ansible: install Kubernetes, monitoring and the app (≈ 25 minutes the first time)

```bash
cd ../ansible
cp secrets.example.yml secrets.yml
code secrets.yml      # put your real e-mail in letsencrypt_email (and admin_email), save (Ctrl+S)
ansible-playbook site.yml
```

Passwords you left empty are generated and saved in `ansible/credentials/` (never in git):

```bash
cat credentials/admin_password            # backoffice (with admin_email)
cat credentials/grafana_admin_password    # Grafana (user « admin »)
```

The last task prints the 4 addresses. HTTPS certificates can take 1–2 minutes after the first deployment.

## 4. Look at it

```bash
ssh azureuser@<IP>            # « terraform output ssh » gives the exact command
kubectl get nodes
kubectl get pods -A           # everything running on the cluster
kubectl get pods,svc,ingress,pvc,hpa -n bebedepot
helm list -A                  # the 3 Helm releases: bebedepot, kube-prometheus-stack, cert-manager
kubectl logs -n bebedepot deploy/bebedepot-api -f
```

In Grafana: **Dashboards → Bébé Dépôt — Application** (API traffic, errors, response time, memory,
database, pods). **Alerting → Alert rules** lists the `BebeDepot*` alerts.

## 5. Demo ideas for the presentation

| Show | Command |
|---|---|
| **Self-healing**: delete a pod, Kubernetes recreates it | `kubectl delete pod -n bebedepot -l app.kubernetes.io/name=api` then `kubectl get pods -n bebedepot -w` |
| **Autoscaling** of the shop under load | in a 2nd terminal: `kubectl run load --rm -it --image=busybox -- sh -c "while true; do wget -q -O- http://bebedepot-web.bebedepot; done"` then `kubectl get hpa -n bebedepot -w` |
| **An alert firing** | `kubectl scale deploy/bebedepot-api -n bebedepot --replicas=0` → after 2 min `BebeDepotApiDown` is *firing* in Grafana; put it back with `--replicas=1` |
| **Metrics live** | use the backoffice, then watch « Trafic par code de réponse » move in Grafana |
| **Helm history / rollback** | `helm history bebedepot -n bebedepot` and `helm rollback bebedepot <revision> -n bebedepot` |
| **Infrastructure as code** | `terraform plan` shows « No changes »; `ansible-playbook site.yml` again shows `changed=0` |

## 6. Deploy a new version of the code

```bash
cd ~/repDepot && git pull
cd infra/ansible && ansible-playbook site.yml --tags app
```

Each git commit becomes a new image tag; Helm upgrades the app with zero manual steps
(`helm rollback` gives you the previous version back).

## 7. Stop paying / clean up

```bash
# Pause (keeps everything, stops the CPU cost): 
az vm deallocate -g bebedepot-rg -n bebedepot-vm      # restart later with « az vm start … »
# Delete everything Terraform created:
cd ~/repDepot/infra/terraform && terraform destroy
```

## 8. If something goes wrong

| Problem | Fix |
|---|---|
| `RequestDisallowedByAzure` / policy error in `terraform apply` | Azure for Students limits regions: set `location = "westeurope"` (or `northeurope`, `swedencentral`…) in `terraform.tfvars`, apply again. |
| `SkuNotAvailable` | That size is not available there: try `vm_size = "Standard_B2as_v2"` or another region. |
| Ansible: `UNREACHABLE` | The VM is still booting: wait 1 minute and run again. Check `ssh azureuser@<IP>` works. |
| Certificate not ready (`kubectl get certificate -n bebedepot` shows `False`) | Wait 2 minutes; then `kubectl describe certificate -n bebedepot`. If Let's Encrypt is rate-limited, set `tls_enabled: false` in `ansible/group_vars/all.yml` and run `ansible-playbook site.yml --tags app,monitoring` (plain HTTP). |
| A pod in `CrashLoopBackOff` | `kubectl logs -n bebedepot <pod> --previous` shows why. |
| Build killed (out of memory) | Run again: the swap (4 GB) is created by the playbook; a bigger `vm_size` also works. |

## 9. Security choices

- No secret in git: `terraform.tfvars`, `*.tfstate`, `ansible/secrets.yml`, `ansible/credentials/`
  and `inventory.ini` are ignored. Passwords are generated by Ansible.
  `secrets.yml` can also be encrypted with `ansible-vault encrypt secrets.yml`.
- SSH key only (no password), fail2ban, Azure firewall open on 22/80/443 only
  (`ssh_allowed_cidr` can restrict SSH to your own IP).
- Secrets reach the pods as a Kubernetes Secret; the chart values file on the server is readable by root only.
- Images are built from the committed code on the server and never pulled from a public registry
  (`imagePullPolicy: Never`).
- API metrics are served on a separate internal port (9464): Prometheus reads them inside the
  cluster, they are not reachable from the internet.
