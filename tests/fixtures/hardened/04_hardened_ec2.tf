resource "aws_security_group" "web" {
  name = "web"
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/8"]
  }
  tags = { Environment = "prod", Owner = "platform" }
}

resource "aws_instance" "app" {
  ami                    = "ami-0123456789abcdef0"
  instance_type          = "t3.small"
  vpc_security_group_ids = [aws_security_group.web.id]
  metadata_options {
    http_tokens   = "required"
    http_endpoint = "enabled"
  }
  root_block_device {
    volume_type = "gp3"
    encrypted   = true
  }
  tags = { Environment = "prod", Owner = "platform" }
}

resource "aws_ebs_volume" "data" {
  availability_zone = "ap-south-1a"
  size              = 50
  type              = "gp3"
  encrypted         = true
  tags              = { Environment = "prod", Owner = "platform" }
}
