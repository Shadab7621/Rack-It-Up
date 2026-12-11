resource "aws_security_group" "api" {
  name = "api-sg"
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_instance" "app" {
  identifier          = "app-db"
  engine              = "postgres"
  instance_class      = "db.t3.micro"
  username            = "postgres"
  password            = "P@ssw0rd12345!"
  publicly_accessible = true
  storage_encrypted   = false
}

resource "aws_s3_bucket" "uploads" {
  bucket = "startup-user-uploads-prod"
  acl    = "public-read"
}
