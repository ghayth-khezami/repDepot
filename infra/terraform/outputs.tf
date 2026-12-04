output "urls" {
  description = "Open these in your browser"
  value = {
    boutique   = "http://shop.${var.domain}"
    backoffice = "http://admin.${var.domain}"
    api        = "http://api.${var.domain}/health"
    grafana    = "http://grafana.${var.domain}"
  }
}

output "admin_email" {
  description = "Backoffice login"
  value       = var.admin_email
}

output "admin_password" {
  description = "Backoffice password — show it with: terraform output -raw admin_password"
  value       = local.admin_password
  sensitive   = true
}

output "grafana_password" {
  description = "Grafana password (user admin) — show it with: terraform output -raw grafana_password"
  value       = local.grafana_password
  sensitive   = true
}
