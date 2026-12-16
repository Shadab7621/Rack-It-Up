variable "sg_id" {
  type = string
}

variable "tg_arn" {
  type = string
}

resource "aws_iam_role" "app" {
  name = "app-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "admin" {
  name = "app-admin-policy"
  role = aws_iam_role.app.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "*"
      Resource = "*"
    }]
  })
}

resource "aws_iam_instance_profile" "app" {
  name = "app-profile"
  role = aws_iam_role.app.name
}

resource "aws_instance" "app" {
  for_each               = toset(["a", "b"])
  ami                    = "ami-0123456789abcdef0"
  instance_type          = "t3.micro"
  iam_instance_profile   = aws_iam_instance_profile.app.name
  vpc_security_group_ids = [var.sg_id]
}

resource "aws_lb_target_group_attachment" "a" {
  target_group_arn = var.tg_arn
  target_id        = aws_instance.app["a"].id
  port             = 8080
}

resource "aws_lb_target_group_attachment" "b" {
  target_group_arn = var.tg_arn
  target_id        = aws_instance.app["b"].id
  port             = 8080
}
