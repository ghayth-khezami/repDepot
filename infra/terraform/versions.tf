terraform {
  required_version = ">= 1.6"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.14"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

# Login: in Azure Cloud Shell you are already logged in. Elsewhere: « az login ».
# The subscription is taken from ARM_SUBSCRIPTION_ID or from var.subscription_id.
provider "azurerm" {
  features {}
  subscription_id = var.subscription_id != "" ? var.subscription_id : null
}
