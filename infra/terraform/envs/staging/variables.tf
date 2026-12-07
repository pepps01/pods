variable "env" { default = "staging" }
variable "region" {
  description = "Open decision (PROVIDERS.md): eu-west-1 or af-south-1"
  default     = "eu-west-1"
}
variable "domain" { default = "staging.pods.ng" }
variable "api_image" { description = "ECR image for the API and worker (same image, different command)" }
variable "db_instance_class" { default = "db.t4g.medium" }
variable "redis_node_type" { default = "cache.t4g.small" }
variable "mq_instance_type" { default = "mq.t3.micro" }
variable "api_desired_count" { default = 2 }
variable "worker_desired_count" { default = 1 }
