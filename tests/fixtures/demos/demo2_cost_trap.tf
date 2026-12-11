resource "aws_eip" "nat" {
  domain = "vpc"
}

resource "aws_nat_gateway" "main" {
  allocation_id = aws_eip.nat.id
  subnet_id     = "subnet-12345"
}

resource "aws_instance" "worker" {
  ami           = "ami-0123456789abcdef0"
  instance_type = "m5.xlarge"
}

resource "aws_ebs_volume" "data" {
  availability_zone = "ap-south-1a"
  size              = 200
  type              = "gp2"
}

resource "aws_eip" "unused" {
  domain = "vpc"
}

resource "aws_cloudwatch_log_group" "app" {
  name = "/aws/app/prod"
}
