export const CHAIN = [
  { id: "internet", label: "Internet", sub: "0.0.0.0/0:443" },
  { id: "lb", label: "aws_lb.web", sub: "public ALB" },
  { id: "app", label: "aws_instance.app", sub: "IMDSv1 on" },
  { id: "role", label: "aws_iam_role.app", sub: "Action * on *" },
  { id: "db", label: "aws_db_instance.users", sub: "unencrypted" },
] as const;
