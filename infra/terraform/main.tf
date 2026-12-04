# ─────────────────────────────────────────────────────────────────────────────
# Bébé Dépôt on the local Kubernetes cluster (Docker Desktop), as code.
#
#   1. Traefik         web entrance: http://*.localhost → the right service
#   2. metrics-server  CPU/memory of pods (needed by the autoscaler and « kubectl top »)
#   3. monitoring      Prometheus + Grafana + Alertmanager (kube-prometheus-stack)
#   4. bebedepot       our app (Helm chart ../helm/bebedepot) with generated passwords
#
# terraform apply = install / update everything · terraform destroy = remove everything
# ─────────────────────────────────────────────────────────────────────────────

# ── Passwords: generated once, kept in the Terraform state (terraform.tfstate, ignored by git) ──
resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "postgres" {
  length  = 32
  special = false
}

resource "random_password" "internal_api_key" {
  length  = 40
  special = false
}

resource "random_password" "admin" {
  length  = 16
  special = false
}

resource "random_password" "grafana" {
  length  = 16
  special = false
}

locals {
  admin_password   = var.admin_password != "" ? var.admin_password : random_password.admin.result
  grafana_password = var.grafana_admin_password != "" ? var.grafana_admin_password : random_password.grafana.result
}

# ── 1. Ingress controller: Traefik, listening on localhost:80 ──
resource "helm_release" "traefik" {
  name             = "traefik"
  namespace        = "traefik"
  create_namespace = true
  repository       = "https://traefik.github.io/charts"
  chart            = "traefik"
  version          = var.chart_versions.traefik
  wait             = true
  timeout          = 600

  values = [yamlencode({
    ingressClass = { enabled = true, isDefaultClass = true }
    service      = { type = "LoadBalancer" } # Docker Desktop publishes it on localhost
    resources = {
      requests = { cpu = "50m", memory = "64Mi" }
      limits   = { memory = "192Mi" }
    }
  })]
}

# Inside the cluster, api.localhost must reach Traefik (not the pod itself).
data "kubernetes_service" "traefik" {
  metadata {
    name      = "traefik"
    namespace = "traefik"
  }
  depends_on = [helm_release.traefik]
}

# ── 2. metrics-server (Docker Desktop does not ship it) ──
resource "helm_release" "metrics_server" {
  name       = "metrics-server"
  namespace  = "kube-system"
  repository = "https://kubernetes-sigs.github.io/metrics-server/"
  chart      = "metrics-server"
  version    = var.chart_versions.metrics_server
  wait       = true
  timeout    = 600

  values = [yamlencode({
    # Docker Desktop's kubelet uses a self-signed certificate.
    args = ["--kubelet-insecure-tls"]
  })]
}

# ── 3. Monitoring: Prometheus + Grafana + Alertmanager ──
resource "helm_release" "monitoring" {
  name             = "kube-prometheus-stack"
  namespace        = "monitoring"
  create_namespace = true
  repository       = "https://prometheus-community.github.io/helm-charts"
  chart            = "kube-prometheus-stack"
  version          = var.chart_versions.kube_prometheus_stack
  wait             = true
  timeout          = 900

  values = [templatefile("${path.module}/values/monitoring.yaml.tftpl", {
    grafana_host = "grafana.${var.domain}"
  })]

  set_sensitive {
    name  = "grafana.adminPassword"
    value = local.grafana_password
  }

  depends_on = [helm_release.traefik]
}

# ── 4. The app ──
resource "helm_release" "bebedepot" {
  name             = "bebedepot"
  namespace        = "bebedepot"
  create_namespace = true
  chart            = "${path.module}/../helm/bebedepot"
  wait             = true
  timeout          = 900

  values = [templatefile("${path.module}/values/app.yaml.tftpl", {
    domain     = var.domain
    image_tag  = var.image_tag
    traefik_ip = data.kubernetes_service.traefik.spec[0].cluster_ip
  })]

  # Secrets are passed separately so they never appear in « terraform plan ».
  set_sensitive {
    name  = "secrets.jwtSecret"
    value = random_password.jwt.result
  }
  set_sensitive {
    name  = "secrets.postgresPassword"
    value = random_password.postgres.result
  }
  set_sensitive {
    name  = "secrets.internalApiKey"
    value = random_password.internal_api_key.result
  }
  set {
    name  = "secrets.adminEmail"
    value = var.admin_email
  }
  set_sensitive {
    name  = "secrets.adminPassword"
    value = local.admin_password
  }
  dynamic "set_sensitive" {
    # Loop over the names (not secret); each value stays sensitive.
    for_each = toset(nonsensitive(keys(var.api_extra_env)))
    content {
      name  = "secrets.extraEnv.${set_sensitive.key}"
      value = var.api_extra_env[set_sensitive.key]
    }
  }

  # The monitoring CRDs (ServiceMonitor, PrometheusRule) must exist first.
  depends_on = [helm_release.monitoring, helm_release.metrics_server]
}
