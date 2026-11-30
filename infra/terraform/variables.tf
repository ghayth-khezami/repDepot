variable "subscription_id" {
  description = "Azure subscription ID (empty = use ARM_SUBSCRIPTION_ID / the Cloud Shell account)"
  type        = string
  default     = ""
}

variable "project" {
  description = "Prefix of every Azure resource name"
  type        = string
  default     = "bebedepot"
}

variable "location" {
  description = "Azure region. Azure for Students only allows some regions: if you get a policy error, try westeurope, northeurope, swedencentral, germanywestcentral…"
  type        = string
  default     = "francecentral"
}

variable "vm_size" {
  description = "Server size: 2 vCPU / 4 GB RAM is the minimum for k3s + the app + Prometheus/Grafana"
  type        = string
  default     = "Standard_B2s"
}

variable "admin_username" {
  description = "Linux user created on the server (used by SSH and Ansible)"
  type        = string
  default     = "azureuser"
}

variable "ssh_public_key_path" {
  description = "Your SSH public key (create it with: ssh-keygen -t ed25519)"
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "ssh_allowed_cidr" {
  description = "Who may connect with SSH (port 22). Safest: your own IP, e.g. \"41.226.10.20/32\". \"*\" = anyone (key still required)"
  type        = string
  default     = "*"
}

variable "os_disk_size_gb" {
  description = "System disk size (images + database + Prometheus data)"
  type        = number
  default     = 64
}

variable "tags" {
  description = "Tags added to every resource"
  type        = map(string)
  default = {
    project = "bebedepot"
    purpose = "devops-school-project"
  }
}
