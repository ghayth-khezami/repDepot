# Tout démarrer depuis le début — pas à pas

Trois situations :

- **A. Vous rallumez le PC** (tout est déjà installé) → 3 minutes, partie 1.
- **B. Vous voulez tout réinstaller de zéro devant l'enseignant** (le plus impressionnant) → 10 minutes, partie 2.
- **C. Montrer le code et faire les démos** → parties 3 et 4.

Toutes les commandes se tapent dans **PowerShell**. Le plus simple : dans **VS Code**, menu
**Terminal → New Terminal** (c'est un PowerShell, déjà dans le dossier du projet).

---

## Partie 1 — Démarrage normal (après avoir rallumé le PC)

**Étape 1.** Ouvrez **Docker Desktop** (menu Démarrer). Attendez en bas à gauche :
**Engine running** puis **Kubernetes running** (vert). Environ 2 minutes.

**Étape 2.** Ouvrez **VS Code** sur le dossier `repDepot`, puis **Terminal → New Terminal** :

```powershell
cd infra
kubectl config use-context docker-desktop
kubectl get pods -A
```

✅ Toutes les lignes affichent `Running` (ou `Completed`). Si certaines affichent `ContainerCreating`,
attendez 1 minute et relancez `kubectl get pods -A`.

**Étape 3.** Ouvrez Chrome :

| Site | Adresse | Connexion |
|---|---|---|
| Boutique | http://shop.localhost | — |
| Backoffice | http://admin.localhost | votre e-mail admin + mot de passe ci-dessous, puis 1801 |
| API | http://api.localhost/health | — |
| Grafana | http://grafana.localhost | `admin` + mot de passe ci-dessous |

Les mots de passe :

```powershell
cd terraform
terraform output -raw admin_password
terraform output -raw grafana_password
cd ..
```

C'est tout : vos données (catégories, déposants, produits) sont toujours là.

---

## Partie 2 — Tout réinstaller de zéro (à faire devant l'enseignant)

Cela montre la chaîne complète en direct : **une commande → Docker → Terraform → Helm → Kubernetes → Prometheus/Grafana**.

⚠️ Cela **efface la base de données** (nouvelle base vide, nouveaux mots de passe). Faites-le
**avant** de créer vos données de démo, ou acceptez de les recréer.

### Étape 1 — Tout supprimer (1 minute)

```powershell
cd infra\terraform
terraform destroy -var image_tag=x -auto-approve
kubectl delete namespace bebedepot monitoring traefik
cd ..
```

✅ `Destroy complete! Resources: 9 destroyed.` puis `namespace "bebedepot" deleted`…

🗣 *« Je supprime tout ce que Terraform a installé : il ne reste que le cluster Kubernetes vide. »*

```powershell
kubectl get pods -A
```

✅ Seuls les pods de `kube-system` restent (le cœur de Kubernetes).

### Étape 2 — Tout réinstaller avec UNE commande (≈ 8 à 10 minutes)

Ouvrez un **deuxième terminal** (bouton **+** du terminal VS Code) et lancez-y la surveillance :

```powershell
kubectl get pods -A -w
```

Dans le **premier terminal** :

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

Ce qui s'affiche, et ce que vous dites :

| Ce que le script affiche | Outil | 🗣 À dire |
|---|---|---|
| `==> Checking the tools` + des `OK` | — | « Le script vérifie que Docker, Kubernetes, Helm et Terraform sont prêts. » |
| `==> Building the images` + `docker build bebedepot/api…` | **Docker** | « Docker construit les 3 images à partir des 3 Dockerfiles. » (rapide : déjà en cache) |
| `Terraform will perform the following actions` … `Plan: 9 to add` | **Terraform** | « Terraform compare le code et le cluster : il doit créer 9 éléments. » |
| `Do you want to perform these actions?` → tapez **yes** | **Terraform** | « Je valide le plan. » |
| `random_password.postgres: Creation complete` | **Terraform** | « Il génère les 5 mots de passe. » |
| `helm_release.traefik: Creating...` `helm_release.metrics_server: Creating...` | **Helm** | « Terraform installe les paquets Helm : d'abord la porte d'entrée et le compteur de CPU… » |
| `helm_release.monitoring: Still creating...` (≈ 4 min) | **Prometheus + Grafana** | « … puis la supervision. » Montrez le 2ᵉ terminal : les pods `monitoring` apparaissent. |
| `helm_release.bebedepot: Creating...` | **Helm + Kubernetes** | « … et enfin mon application. Dans le 2ᵉ terminal on voit la base, l'API, la boutique et le backoffice démarrer. » |
| `Apply complete! Resources: 9 added` puis `==> Ready!` + les adresses | — | « Tout est installé, avec les adresses et les mots de passe. » |

Arrêtez la surveillance du 2ᵉ terminal avec **Ctrl+C**.

### Étape 3 — Vérifier

```powershell
kubectl get pods -A
helm list -A
```

Ouvrez les 4 sites (partie 1, étape 3). Les **nouveaux mots de passe** sont affichés à la fin du script
(ou `terraform output -raw admin_password` dans `infra\terraform`).

---

## Partie 3 — Montrer le code, dans l'ordre

Ouvrez ces fichiers dans VS Code (**Ctrl+P** puis tapez le nom) :

| # | Fichier | Ce qu'il faut montrer | 🗣 À dire |
|---|---|---|---|
| 1 | `web/Dockerfile` | les 2 `FROM` (2 étapes), `USER node` | « Construction en 2 étapes, l'application tourne sans droits administrateur. » |
| 2 | `infra/deploy.ps1` | les 3 parties : vérifications, `docker build`, `terraform apply` | « La commande unique. » |
| 3 | `infra/terraform/main.tf` | `random_password`, les 4 `helm_release`, `set_sensitive`, `depends_on` | « La liste de ce que contient le cluster, avec les mots de passe générés. » |
| 4 | `infra/helm/bebedepot/values.yaml` | `images`, `resources`, `autoscaling` | « Les réglages de mon chart. » |
| 5 | `infra/helm/bebedepot/templates/api.yaml` | `initContainers` (wait-for-postgres, migrate), `livenessProbe` | « L'API attend la base, applique les migrations, et Kubernetes la surveille. » |
| 6 | `infra/helm/bebedepot/templates/postgres.yaml` | `StatefulSet`, `volumeClaimTemplates` | « La base a son propre disque : les données survivent aux redémarrages. » |
| 7 | `server/src/common/metrics.ts` | `new Counter`, `new Histogram`, `startMetricsServer` | « L'API compte et chronomètre chaque requête, sur un port interne. » |
| 8 | `infra/helm/bebedepot/templates/monitoring.yaml` | `ServiceMonitor`, `PrometheusRule` | « Prometheus lit ces chiffres toutes les 30 s ; les 6 alertes sont du code. » |

Puis dans le terminal :

```powershell
docker images | findstr bebedepot
cd terraform
terraform state list
$tag = (kubectl get deploy bebedepot-api -n bebedepot -o jsonpath="{.spec.template.spec.containers[0].image}").Split(':')[1]
terraform plan -var image_tag=$tag
cd ..
helm history bebedepot -n bebedepot
kubectl get pods,svc,ingress,pvc,hpa -n bebedepot
```

✅ `terraform plan` → **No changes. Your infrastructure matches the configuration.**

---

## Partie 4 — Les 3 démos

**Démo 1 — Auto-réparation**

```powershell
kubectl delete pod -n bebedepot -l app.kubernetes.io/name=api
kubectl get pods -n bebedepot -w
```

🗣 « J'ai supprimé le pod de l'API : Kubernetes en recrée un tout seul. » (Ctrl+C quand il est `Running`.)

**Démo 2 — Montée en charge (autoscaling)** — terminal 1 :

```powershell
kubectl run load --rm -it --image=busybox --restart=Never -- sh -c "while true; do wget -q -O- http://bebedepot-web.bebedepot >/dev/null; done"
```

Terminal 2 :

```powershell
kubectl get hpa,pods -n bebedepot -w
```

🗣 « J'envoie du trafic en continu : au-delà de 70 % de CPU, Kubernetes ajoute des pods de la boutique. »
(1 à 3 minutes ; Ctrl+C dans le terminal 1 pour arrêter.)

**Démo 3 — Une alerte**

```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=0
```

Grafana → tableau de bord **Bébé Dépôt — Application** : « API en ligne » passe au rouge.
Après 2 à 3 minutes : ☰ → **Alerting → Alert rules** → `BebeDepotApiDown` = **Firing**.

```powershell
kubectl scale deploy/bebedepot-api -n bebedepot --replicas=1
```

🗣 « L'API a disparu : le tableau de bord le montre et l'alerte se déclenche. »

**Bonus — la page de Prometheus**

```powershell
kubectl port-forward -n monitoring svc/kube-prometheus-stack-prometheus 9090
```

Ouvrez http://localhost:9090/targets → `bebedepot-api` et `bebedepot-postgres` sont **UP**. Ctrl+C pour arrêter.

---

## Si quelque chose ne va pas

| Problème | Solution |
|---|---|
| `kubectl` répond « connection refused » | Docker Desktop n'est pas démarré ou Kubernetes n'est pas vert : attendez |
| Un site ne s'ouvre pas | `kubectl get pods -A` : attendez que tout soit `Running` |
| Le backoffice refuse le mot de passe | Après une réinstallation, il a changé : `terraform output -raw admin_password` dans `infra\terraform` |
| `deploy.ps1` s'arrête sur une erreur | Relancez-le : il reprend où il s'était arrêté |
