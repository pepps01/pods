terraform {
  required_version = ">= 1.9"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  backend "s3" {
    # Filled with -backend-config at init: bucket, key = "pods/staging.tfstate", region, dynamodb_table.
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = { project = "pods", env = var.env } }
}
