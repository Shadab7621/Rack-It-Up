"""Attack paths through Lambda, API Gateway, ECS and EKS, not only EC2."""

from engine.pipeline import analyze_hcl

ROLE = '''
resource "aws_iam_role" "r" {
  name = "r"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "SVC" }, Action = "sts:AssumeRole" }] })
}
resource "aws_iam_role_policy" "r" {
  name = "r"
  role = aws_iam_role.r.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject"], Resource = "*" }] })
}
resource "aws_s3_bucket" "data" { bucket = "data" }
resource "aws_s3_bucket_public_access_block" "data" {
  bucket = aws_s3_bucket.data.id
  block_public_acls = true
  block_public_policy = true
  ignore_public_acls = true
  restrict_public_buckets = true
}
'''


def _paths(tf: str) -> list[list[str]]:
    return [f.path for f in analyze_hcl(tf).findings if f.rule == "attack-path"]


def test_lambda_function_url_reaches_bucket():
    tf = ROLE.replace("SVC", "lambda.amazonaws.com") + '''
resource "aws_lambda_function" "fn" {
  function_name = "fn"
  role = aws_iam_role.r.arn
  handler = "h"
  runtime = "python3.12"
  filename = "f.zip"
}
resource "aws_lambda_function_url" "url" {
  function_name = aws_lambda_function.fn.function_name
  authorization_type = "NONE"
}
'''
    assert _paths(tf) == [["internet", "aws_lambda_function_url.url", "aws_lambda_function.fn", "aws_iam_role.r", "aws_s3_bucket.data"]]


def test_lambda_url_with_iam_auth_has_no_path():
    tf = ROLE.replace("SVC", "lambda.amazonaws.com") + '''
resource "aws_lambda_function" "fn" {
  function_name = "fn"
  role = aws_iam_role.r.arn
  handler = "h"
  runtime = "python3.12"
  filename = "f.zip"
}
resource "aws_lambda_function_url" "url" {
  function_name = aws_lambda_function.fn.function_name
  authorization_type = "AWS_IAM"
}
'''
    assert _paths(tf) == []


def test_api_gateway_without_auth_reaches_bucket():
    tf = ROLE.replace("SVC", "lambda.amazonaws.com") + '''
resource "aws_lambda_function" "fn" {
  function_name = "fn"
  role = aws_iam_role.r.arn
  handler = "h"
  runtime = "python3.12"
  filename = "f.zip"
}
resource "aws_api_gateway_rest_api" "api" { name = "api" }
resource "aws_api_gateway_method" "m" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  resource_id = "x"
  http_method = "POST"
  authorization = "NONE"
}
resource "aws_api_gateway_integration" "i" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  resource_id = "x"
  http_method = "POST"
  type = "AWS_PROXY"
  uri = aws_lambda_function.fn.invoke_arn
}
'''
    paths = _paths(tf)
    assert paths and paths[0][:3] == ["internet", "aws_api_gateway_integration.i", "aws_lambda_function.fn"]


def test_ecs_service_behind_public_alb_reaches_bucket():
    tf = ROLE.replace("SVC", "ecs-tasks.amazonaws.com") + '''
resource "aws_lb" "alb" {
  name = "alb"
  internal = false
}
resource "aws_lb_target_group" "tg" {
  name = "tg"
  port = 80
  protocol = "HTTP"
  vpc_id = "v"
}
resource "aws_lb_listener" "l" {
  load_balancer_arn = aws_lb.alb.arn
  port = 80
  default_action {
    type = "forward"
    target_group_arn = aws_lb_target_group.tg.arn
  }
}
resource "aws_ecs_task_definition" "t" {
  family = "t"
  task_role_arn = aws_iam_role.r.arn
  container_definitions = "[]"
}
resource "aws_ecs_service" "s" {
  name = "s"
  cluster = "c"
  desired_count = 2
  task_definition = aws_ecs_task_definition.t.arn
  load_balancer {
    target_group_arn = aws_lb_target_group.tg.arn
    container_name = "app"
    container_port = 80
  }
}
'''
    assert _paths(tf) == [["internet", "aws_lb.alb", "aws_ecs_service.s", "aws_ecs_task_definition.t", "aws_iam_role.r", "aws_s3_bucket.data"]]


def test_public_eks_cluster_reaches_bucket_through_node_role():
    tf = ROLE.replace("SVC", "ec2.amazonaws.com") + '''
resource "aws_eks_cluster" "c" {
  name = "c"
  role_arn = "arn:aws:iam::123456789012:role/eks"
  vpc_config {
    subnet_ids = ["s"]
  }
}
resource "aws_eks_node_group" "ng" {
  cluster_name = aws_eks_cluster.c.name
  node_group_name = "ng"
  node_role_arn = aws_iam_role.r.arn
  subnet_ids = ["s"]
  scaling_config {
    desired_size = 1
    min_size = 1
    max_size = 1
  }
}
'''
    assert _paths(tf) == [["internet", "aws_eks_cluster.c", "aws_eks_node_group.ng", "aws_iam_role.r", "aws_s3_bucket.data"]]
    private = tf.replace('subnet_ids = ["s"]\n  }\n}\nresource "aws_eks_node_group"', 'subnet_ids = ["s"]\n    endpoint_public_access = false\n  }\n}\nresource "aws_eks_node_group"')
    assert _paths(private) == []
