resource "aws_db_instance" "users" {
  identifier          = "users-db"
  engine              = "postgres"
  instance_class      = "db.t3.micro"
  allocated_storage   = 20
  username            = "app"
  password            = "change-me-123"
  publicly_accessible = false
  storage_encrypted   = false
  skip_final_snapshot = true
}
