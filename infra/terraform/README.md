# Terraform (AWS) — skeleton

Code only; nothing here has been applied. It follows BUILD_PLAN "Deployment": ECS Fargate for
the API and worker, RDS Postgres, ElastiCache Redis, Amazon MQ (RabbitMQ), S3 + CloudFront for
media, Secrets Manager. Decisions still open in `docs/PROVIDERS.md` (region, Amazon MQ vs
CloudAMQP, Vercel vs ECS for the web) are variables here.

```
envs/staging/   one environment = one root module (state in S3 + DynamoDB lock)
main.tf         network, data stores, media buckets, ECS services
variables.tf
```

Before the first `terraform apply`: create the state bucket and lock table, request the ACM
certificates, and fill `terraform.tfvars` (not committed).
