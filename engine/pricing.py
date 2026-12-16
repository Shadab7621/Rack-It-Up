"""AWS public price list snapshot (USD -> INR) for deterministic cost estimation.

Prices are on-demand, Asia Pacific (Mumbai) `ap-south-1`, read from Infracost's price list in December 2026 (the same
region the demos and the Action default use). p3 instances are not sold in that region, so they keep the us-east-1 rate.
"""

USD_TO_INR = 85.0
HOURS_PER_MONTH = 730

# Hourly on-demand rates in USD
EC2_HOURLY_USD: dict[str, float] = {
    "t3.nano": 0.0056,
    "t3.micro": 0.0112,
    "t3.small": 0.0224,
    "t3.medium": 0.0448,
    "t3.large": 0.0896,
    "t3.xlarge": 0.1792,
    "m5.large": 0.101,
    "m5.xlarge": 0.202,
    "m5.2xlarge": 0.404,
    "c5.large": 0.085,
    "c5.xlarge": 0.17,
    "r5.large": 0.13,
    "r5.xlarge": 0.26,
    "t3.2xlarge": 0.3584,
    "m5.4xlarge": 0.808,
    "m5.8xlarge": 1.616,
    "c5.2xlarge": 0.34,
    "c5.4xlarge": 0.68,
    "r5.2xlarge": 0.52,
    "r5.4xlarge": 1.04,
    "m5.12xlarge": 2.424,
    "m5.16xlarge": 3.232,
    "m5.24xlarge": 4.848,
    "m5.metal": 4.848,
    "c5.9xlarge": 1.53,
    "c5.12xlarge": 2.04,
    "c5.18xlarge": 3.06,
    "c5.metal": 4.08,
    "r5.8xlarge": 2.08,
    "r5.12xlarge": 3.12,
    "r5.metal": 6.24,
    "m6i.large": 0.101,
    "m6i.xlarge": 0.202,
    "m6i.2xlarge": 0.404,
    "m6i.4xlarge": 0.808,
    "m6i.8xlarge": 1.616,
    "m6i.12xlarge": 2.424,
    "m6i.16xlarge": 3.232,
    "m6i.24xlarge": 4.848,
    "m6i.32xlarge": 6.464,
    "m6i.metal": 6.464,
    "g4dn.xlarge": 0.579,
    "g4dn.12xlarge": 4.306,
    "g5.xlarge": 1.208,
    "g5.12xlarge": 6.8109,
    "g5.48xlarge": 19.5586,
    "p3.2xlarge": 3.06,
    "p3.8xlarge": 12.24,
    "p4d.24xlarge": 26.3444,
    "p5.48xlarge": 66.048,
}

# Provisioned storage performance, per month
EBS_IOPS_PER_IOPS_USD = {"io1": 0.068, "io2": 0.068, "gp3": 0.0057}  # gp3: only IOPS above 3000 (scaled from us-east-1)
EBS_IO_PER_GB_USD = {"io1": 0.131, "io2": 0.131, "st1": 0.051, "sc1": 0.0174}
EBS_GP3_FREE_IOPS = 3000
EBS_GP3_PER_THROUGHPUT_USD = 0.0456  # per MB/s above 125 (scaled from us-east-1)

MSK_BROKER_HOURLY_USD: dict[str, float] = {
    "kafka.t3.small": 0.0491,
    "kafka.m5.large": 0.221,
    "kafka.m5.xlarge": 0.442,
    "kafka.m5.2xlarge": 0.884,
    "kafka.m5.4xlarge": 1.768,
}
SAGEMAKER_HOURLY_USD: dict[str, float] = {
    "ml.t2.medium": 0.056,
    "ml.m5.large": 0.134,
    "ml.m5.xlarge": 0.269,
    "ml.m5.2xlarge": 0.538,
    "ml.c5.xlarge": 0.238,
    "ml.g4dn.xlarge": 0.94,
    "ml.g5.xlarge": 1.408,
    "ml.g5.12xlarge": 7.09,
    "ml.p3.2xlarge": 3.825,
    "ml.p4d.24xlarge": 37.688,
}
KINESIS_SHARD_HOURLY_USD = 0.015

RDS_HOURLY_USD: dict[str, float] = {
    "db.t3.micro": 0.026,
    "db.t3.small": 0.053,
    "db.t3.medium": 0.106,
    "db.t3.large": 0.212,
    "db.m5.large": 0.253,
    "db.m5.xlarge": 0.506,
    "db.m5.2xlarge": 1.012,
    "db.m5.4xlarge": 2.024,
    "db.r5.large": 0.285,
    "db.r5.xlarge": 0.57,
    "db.r5.2xlarge": 1.14,
    "db.r5.4xlarge": 2.28,
}

# Managed data services, per node-hour
REDSHIFT_HOURLY_USD: dict[str, float] = {
    "dc2.large": 0.315,
    "dc2.8xlarge": 6.1,
    "ra3.xlplus": 1.235,
    "ra3.4xlarge": 3.706,
    "ra3.16xlarge": 14.827,
}

ELASTICACHE_HOURLY_USD: dict[str, float] = {
    "cache.t3.micro": 0.021,
    "cache.t3.small": 0.043,
    "cache.t3.medium": 0.085,
    "cache.m5.large": 0.163,
    "cache.m5.xlarge": 0.325,
    "cache.m5.2xlarge": 0.65,
    "cache.r5.large": 0.222,
    "cache.r5.xlarge": 0.445,
    "cache.r5.2xlarge": 0.889,
    "cache.r5.4xlarge": 1.778,
    "cache.r6g.large": 0.211,
    "cache.r6g.xlarge": 0.422,
    "cache.r6g.2xlarge": 0.844,
}

OPENSEARCH_HOURLY_USD: dict[str, float] = {
    "t3.small.search": 0.053,
    "t3.medium.search": 0.106,
    "m5.large.search": 0.149,
    "m5.xlarge.search": 0.298,
    "m5.2xlarge.search": 0.596,
    "r5.large.search": 0.192,
    "r5.xlarge.search": 0.384,
    "r5.2xlarge.search": 0.767,
    "r5.4xlarge.search": 1.534,
}

# Lambda provisioned concurrency is billed per GB-hour whether or not the function is invoked
LAMBDA_PROVISIONED_GB_HOURLY_USD = 0.0162
FARGATE_VCPU_HOURLY_USD = 0.04256
FARGATE_GB_HOURLY_USD = 0.004655

NAT_GATEWAY_HOURLY_USD = 0.056
NAT_GATEWAY_PER_GB_USD = 0.056
ALB_HOURLY_USD = 0.0239
EKS_CLUSTER_HOURLY_USD = 0.10
RDS_STORAGE_PER_GB_USD = 0.131  # gp2, per GB-month
EIP_IDLE_HOURLY_USD = 0.005
EBS_GP2_PER_GB_USD = 0.114
EBS_GP3_PER_GB_USD = 0.0912
CW_LOGS_INGEST_PER_GB_USD = 0.50


def usd_to_inr(usd: float) -> float:
    """Convert USD amount to INR rounded to nearest rupee."""
    return round(usd * USD_TO_INR, 2)
