output "public_ip" {
  description = "Public IP address of the server"
  value       = azurerm_public_ip.ip.ip_address
}

output "ssh" {
  description = "Command to connect to the server"
  value       = "ssh ${var.admin_username}@${azurerm_public_ip.ip.ip_address}"
}

output "urls" {
  description = "Addresses of the app once Ansible has deployed it"
  value = {
    boutique   = "https://shop.${local.domain}"
    backoffice = "https://admin.${local.domain}"
    api        = "https://api.${local.domain}/health"
    grafana    = "https://grafana.${local.domain}"
  }
}
