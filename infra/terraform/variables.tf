variable "kubeconfig_path" {
  description = "kubectl configuration file (Docker Desktop writes it here)"
  type        = string
  default     = "~/.kube/config"
}

variable "kube_context" {
  description = "Kubernetes cluster to use: Docker Desktop's local cluster"
  type        = string
  default     = "docker-desktop"
}

variable "image_tag" {
  description = "Tag of the 3 app images built by deploy.ps1 (git commit)"
  type        = string
}

variable "domain" {
  description = "Base domain: shop.<domain>, admin.<domain>, api.<domain>, grafana.<domain>"
  type        = string
  default     = "localhost"
}

variable "admin_email" {
  description = "Backoffice login created in the new database"
  type        = string
  default     = "eya@bebedepot.tn"
}

variable "admin_password" {
  description = "Backoffice password (empty = generated, see « terraform output -raw admin_password »)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "grafana_admin_password" {
  description = "Grafana password for user admin (empty = generated)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "api_extra_env" {
  description = "Optional extra secret settings for the API (same names as server/.env), e.g. { KHEZAMI_PHONE = \"55 863 578\" }"
  type        = map(string)
  default     = {}
  sensitive   = true
}

# Pinned versions: the same deployment every time.
variable "chart_versions" {
  description = "Versions of the community Helm charts"
  type        = map(string)
  default = {
    traefik               = "33.2.1"
    metrics_server        = "3.12.2"
    kube_prometheus_stack = "66.3.1"
  }
}
