provider "aws" {
  region = "ap-south-1"
}

locals {
  aurora_master_pw = "ProdFintech!Pass2026"
}

resource "aws_vpc" "main" {
  cidr_block = "10.30.0.0/16"
  tags       = { Owner = "app-team", Environment = "production" }
}

resource "aws_security_group" "bastion" {
  name        = "prod-bastion-sg"
  description = "Attached to internet-facing v5 ingress rules"
  vpc_id      = aws_vpc.main.id
  tags        = { Owner = "app-team", Environment = "production" }
}

resource "aws_vpc_security_group_ingress_rule" "open_ssh" {
  security_group_id = aws_security_group.bastion.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 22
  ip_protocol       = "tcp"
  to_port           = 22
}

resource "aws_vpc_security_group_ingress_rule" "open_rdp" {
  security_group_id = aws_security_group.bastion.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 3389
  ip_protocol       = "tcp"
  to_port           = 3389
}

resource "aws_iam_role" "cross_account_admin" {
  name = "prod-partner-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { AWS = "*" }
      Action    = "sts:AssumeRole"
    }]
  })
  tags = { Owner = "app-team", Environment = "production" }
}

resource "aws_iam_role_policy" "service_wildcards" {
  name = "prod-partner-wildcards"
  role = aws_iam_role.cross_account_admin.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["iam:*", "rds:*", "s3:*", "secretsmanager:*"]
      Resource = "arn:aws:*"
    }]
  })
}

resource "aws_rds_cluster" "ledger_aurora" {
  cluster_identifier      = "prod-ledger-aurora"
  engine                  = "aurora-postgresql"
  master_username         = "postgres"
  master_password         = local.aurora_master_pw
  storage_encrypted       = false
  backup_retention_period = 0
  skip_final_snapshot     = true
}

resource "aws_rds_cluster_instance" "ledger_nodes" {
  count               = 2
  identifier          = "prod-ledger-node-${count.index}"
  cluster_identifier  = aws_rds_cluster.ledger_aurora.id
  instance_class      = "db.r5.4xlarge"
  engine              = aws_rds_cluster.ledger_aurora.engine
  publicly_accessible = true
}

resource "aws_dynamodb_table" "sessions" {
  name         = "prod-user-sessions"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "session_id"

  attribute {
    name = "session_id"
    type = "S"
  }
}

resource "aws_lambda_function" "checkout" {
  function_name = "prod-checkout-api"
  role          = aws_iam_role.cross_account_admin.arn
  handler       = "app.handler"
  runtime       = "python3.12"
  filename      = "checkout.zip"

  environment {
    variables = {
      DATABASE_URI = "postgresql://postgres:ProdFintech!Pass2026@prod-ledger.internal:5432/payments"
    }
  }
}

resource "aws_eks_node_group" "heavy_workers" {
  cluster_name    = "prod-eks"
  node_group_name = "gpu-or-heavy-workers"
  node_role_arn   = aws_iam_role.cross_account_admin.arn
  subnet_ids      = ["subnet-11111111", "subnet-22222222"]
  instance_types  = ["m5.4xlarge"]

  scaling_config {
    desired_size = 10
    max_size     = 20
    min_size     = 5
  }
}
