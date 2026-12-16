resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/16"
  tags       = { Environment = "prod", Owner = "platform" }
}

resource "aws_security_group" "db" {
  name   = "db"
  vpc_id = aws_vpc.main.id
  ingress {
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/16"]
  }
  tags = { Environment = "prod", Owner = "platform" }
}

resource "aws_kms_key" "db" {
  description         = "db key"
  enable_key_rotation = true
  tags                = { Environment = "prod", Owner = "platform" }
}

resource "aws_db_instance" "main" {
  identifier              = "app"
  engine                  = "postgres"
  instance_class          = "db.t3.small"
  allocated_storage       = 20
  storage_encrypted       = true
  kms_key_id              = aws_kms_key.db.arn
  publicly_accessible     = false
  backup_retention_period = 7
  vpc_security_group_ids  = [aws_security_group.db.id]
  tags                    = { Environment = "prod", Owner = "platform" }
}
