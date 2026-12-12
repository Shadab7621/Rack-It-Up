export const CHAIN = [
  { id: "internet", label: "Internet", sub: "public" },
  { id: "lb", label: "Load balancer", sub: "public ALB" },
  { id: "app", label: "Server", sub: "IMDSv1 on" },
  { id: "role", label: "Admin role", sub: "Action * on *" },
  { id: "db", label: "Database", sub: "unencrypted" },
] as const;
