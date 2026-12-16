# Silent financial and security blind-spot benchmark (next wave after PR #32).
# Realistic AWS Terraform mistakes that used to pass Obex cleanly while adding silent spend
# and cross-account or privilege-escalation exposure.

provider "aws" {
  region = "ap-south-1"
}

resource "aws_vpc" "core" {
  cidr_block = "10.40.0.0/16"
  tags       = { Owner = "platform", Environment = "production" }
}

resource "aws_subnet" "app_a" {
  vpc_id            = aws_vpc.core.id
  cidr_block        = "10.40.1.0/24"
  availability_zone = "ap-south-1a"
  tags              = { Owner = "platform", Environment = "production" }
}

resource "aws_subnet" "app_b" {
  vpc_id            = aws_vpc.core.id
  cidr_block        = "10.40.2.0/24"
  availability_zone = "ap-south-1b"
  tags              = { Owner = "platform", Environment = "production" }
}

# 1. External-account trust with no ExternalId or OrgID condition
resource "aws_iam_role" "vendor_sync" {
  name = "prod-analytics-sync"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { AWS = "arn:aws:iam::999988887777:root" }
      Action    = "sts:AssumeRole"
    }]
  })
  tags = { Owner = "platform", Environment = "production" }
}

# 2. IAM privilege escalation through explicit actions (no `:*`)
resource "aws_iam_role_policy" "silent_privesc" {
  name = "prod-sync-helper"
  role = aws_iam_role.vendor_sync.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "iam:CreateAccessKey",
        "iam:AttachRolePolicy",
        "iam:PassRole",
        "s3:GetObject",
        "secretsmanager:GetSecretValue"
      ]
      Resource = "*"
    }]
  })
}

# 3. Auto Scaling fleet from a launch template (IMDSv1, unencrypted gp2, 12 x m5.4xlarge)
resource "aws_launch_template" "worker_lt" {
  name_prefix   = "prod-worker-"
  image_id      = "ami-0c55b159cbfafe1f0"
  instance_type = "m5.4xlarge"

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "optional"
  }

  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size = 500
      volume_type = "gp2"
      encrypted   = false
    }
  }
}

resource "aws_autoscaling_group" "worker_fleet" {
  name                = "prod-worker-asg"
  desired_capacity    = 12
  min_size            = 8
  max_size            = 24
  vpc_zone_identifier = [aws_subnet.app_a.id, aws_subnet.app_b.id]

  launch_template {
    id      = aws_launch_template.worker_lt.id
    version = "$Latest"
  }
}

# 4. Public unencrypted Redshift warehouse
resource "aws_redshift_cluster" "warehouse" {
  cluster_identifier  = "prod-warehouse"
  node_type           = "ra3.4xlarge"
  number_of_nodes     = 4
  database_name       = "analytics"
  master_username     = "bi_admin"
  encrypted           = false
  publicly_accessible = true
  skip_final_snapshot = true
}

# 5. Unencrypted ElastiCache
resource "aws_elasticache_replication_group" "cache" {
  replication_group_id       = "prod-session-cache"
  description                = "Session store without transit or at-rest encryption"
  node_type                  = "cache.r5.2xlarge"
  num_cache_clusters         = 3
  at_rest_encryption_enabled = false
  transit_encryption_enabled = false
}

# 6. Idle provisioned Lambda concurrency
resource "aws_lambda_provisioned_concurrency_config" "always_warm" {
  function_name                     = "billing-worker"
  provisioned_concurrent_executions = 500
  qualifier                         = "prod"
}

# 7. Hard-coded DB password hidden by an interpolated endpoint
resource "aws_ecs_task_definition" "worker_task" {
  family                   = "prod-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "4096"
  memory                   = "16384"
  execution_role_arn       = aws_iam_role.vendor_sync.arn

  container_definitions = jsonencode([{
    name  = "worker"
    image = "123456789012.dkr.ecr.ap-south-1.amazonaws.com/worker:latest"
    environment = [{
      name  = "CONN_STRING"
      value = "postgresql://bi_admin:SilentDrain!2026@${aws_redshift_cluster.warehouse.endpoint}/analytics"
    }]
  }])
}
