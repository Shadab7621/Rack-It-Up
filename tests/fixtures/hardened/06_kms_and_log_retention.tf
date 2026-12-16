resource "aws_kms_key" "app" {
  description         = "app"
  enable_key_rotation = true
  tags                = { Environment = "prod", Owner = "platform" }
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/aws/app/prod"
  retention_in_days = 30
  tags              = { Environment = "prod", Owner = "platform" }
}
