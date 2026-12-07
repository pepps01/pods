locals {
  name = "pods-${var.env}"
}

# ── Network ───────────────────────────────────────────────────────────────
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.0"

  name               = local.name
  cidr               = "10.20.0.0/16"
  azs                = ["${var.region}a", "${var.region}b"]
  public_subnets     = ["10.20.0.0/24", "10.20.1.0/24"]
  private_subnets    = ["10.20.10.0/24", "10.20.11.0/24"]
  enable_nat_gateway = true
  single_nat_gateway = true
}

# ── Data stores ───────────────────────────────────────────────────────────
resource "aws_security_group" "data" {
  name   = "${local.name}-data"
  vpc_id = module.vpc.vpc_id
  ingress {
    description     = "From ECS tasks only"
    from_port       = 0
    to_port         = 65535
    protocol        = "tcp"
    security_groups = [aws_security_group.tasks.id]
  }
}

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = module.vpc.private_subnets
}

resource "aws_db_instance" "postgres" {
  identifier                  = local.name
  engine                      = "postgres"
  engine_version              = "17"
  instance_class              = var.db_instance_class
  allocated_storage           = 50
  storage_encrypted           = true
  db_name                     = "pods"
  username                    = "pods"
  manage_master_user_password = true # password lives in Secrets Manager
  db_subnet_group_name        = aws_db_subnet_group.main.name
  vpc_security_group_ids      = [aws_security_group.data.id]
  backup_retention_period     = 7
  multi_az                    = var.env == "production"
  deletion_protection         = true
  skip_final_snapshot         = false
  final_snapshot_identifier   = "${local.name}-final"
}

resource "aws_elasticache_subnet_group" "main" {
  name       = local.name
  subnet_ids = module.vpc.private_subnets
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id       = local.name
  description                = "Pods rate limits, caches, token revocation"
  engine                     = "redis"
  node_type                  = var.redis_node_type
  num_cache_clusters         = 1
  subnet_group_name          = aws_elasticache_subnet_group.main.name
  security_group_ids         = [aws_security_group.data.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
}

resource "aws_mq_broker" "rabbit" {
  broker_name         = local.name
  engine_type         = "RabbitMQ"
  engine_version      = "3.13"
  host_instance_type  = var.mq_instance_type
  deployment_mode     = "SINGLE_INSTANCE"
  publicly_accessible = false
  subnet_ids          = [module.vpc.private_subnets[0]]
  security_groups     = [aws_security_group.data.id]
  user {
    username = "pods"
    password = random_password.mq.result
  }
}

resource "random_password" "mq" {
  length  = 32
  special = false
}

# ── Media ─────────────────────────────────────────────────────────────────
resource "aws_s3_bucket" "media_public" { bucket = "${local.name}-media-public" }
resource "aws_s3_bucket" "media_private" { bucket = "${local.name}-media-private" }

resource "aws_s3_bucket_public_access_block" "private" {
  bucket                  = aws_s3_bucket.media_private.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Browsers upload straight to S3 with presigned PUTs.
resource "aws_s3_bucket_cors_configuration" "uploads" {
  for_each = { public = aws_s3_bucket.media_public.id, private = aws_s3_bucket.media_private.id }
  bucket   = each.value
  cors_rule {
    allowed_methods = ["PUT"]
    allowed_origins = ["https://${var.domain}"]
    allowed_headers = ["content-type"]
    max_age_seconds = 3600
  }
}

# CloudFront in front of the public bucket (origin access control) — MEDIA_CDN_URL.
# TODO: aws_cloudfront_distribution + aws_cloudfront_origin_access_control + bucket policy.

# ── Compute ───────────────────────────────────────────────────────────────
resource "aws_security_group" "tasks" {
  name   = "${local.name}-tasks"
  vpc_id = module.vpc.vpc_id
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_ecs_cluster" "main" {
  name = local.name
  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

# TODO before first apply:
#  - aws_ecs_task_definition for api (node dist/main.js) and worker (node dist/worker.js), env from
#    Secrets Manager (DATABASE_URL, REDIS_URL, RABBITMQ_URL, JWT_SECRET, PAYSTACK_SECRET_KEY, ...)
#  - aws_ecs_service api (var.api_desired_count) behind an ALB with ACM cert, health check /api/v1/health
#  - aws_ecs_service worker (var.worker_desired_count), no load balancer
#  - task role: s3:PutObject/GetObject/HeadObject on both media buckets
#  - a one-off task for `drizzle-kit migrate` run by CI before each deploy
#  - AWS WAF (managed rules) on the ALB — docs/SECURITY.md open item 4
