"""AWS public price list snapshot (USD -> INR) for deterministic cost estimation."""

USD_TO_INR = 85.0
HOURS_PER_MONTH = 730

# Monthly or hourly snapshot rates in USD (standard on-demand us-east-1/ap-south-1 ballpark)
EC2_HOURLY_USD: dict[str, float] = {
    "t3.nano": 0.0052,
    "t3.micro": 0.0104,
    "t3.small": 0.0208,
    "t3.medium": 0.0416,
    "t3.large": 0.0832,
    "t3.xlarge": 0.1664,
    "m5.large": 0.096,
    "m5.xlarge": 0.192,
    "m5.2xlarge": 0.384,
    "c5.large": 0.085,
    "c5.xlarge": 0.17,
    "r5.large": 0.126,
    "r5.xlarge": 0.252,
    "t3.2xlarge": 0.3328,
    "m5.4xlarge": 0.768,
    "m5.8xlarge": 1.536,
    "c5.2xlarge": 0.34,
    "c5.4xlarge": 0.68,
    "r5.2xlarge": 0.504,
    "r5.4xlarge": 1.008,
    "m5.12xlarge": 2.304,
    "m5.16xlarge": 3.072,
    "m5.24xlarge": 4.608,
    "m5.metal": 4.608,
    "c5.9xlarge": 1.53,
    "c5.12xlarge": 2.04,
    "c5.18xlarge": 3.06,
    "c5.metal": 4.08,
    "r5.8xlarge": 2.016,
    "r5.12xlarge": 3.024,
    "r5.metal": 6.048,
    "m6i.large": 0.096,
    "m6i.xlarge": 0.192,
    "m6i.2xlarge": 0.384,
    "m6i.4xlarge": 0.768,
    "m6i.8xlarge": 1.536,
    "m6i.12xlarge": 2.304,
    "m6i.16xlarge": 3.072,
    "m6i.24xlarge": 4.608,
    "m6i.32xlarge": 6.144,
    "m6i.metal": 6.144,
    # GPU instances
    "g4dn.xlarge": 0.526,
    "g4dn.12xlarge": 3.912,
    "g5.xlarge": 1.006,
    "g5.12xlarge": 5.672,
    "g5.48xlarge": 16.288,
    "p3.2xlarge": 3.06,
    "p3.8xlarge": 12.24,
    "p4d.24xlarge": 32.773,
    "p5.48xlarge": 98.32,
}

# Provisioned storage performance, per month
EBS_IOPS_PER_IOPS_USD = {"io1": 0.065, "io2": 0.065, "gp3": 0.005}  # gp3: only IOPS above 3000
EBS_IO_PER_GB_USD = {"io1": 0.125, "io2": 0.125, "st1": 0.045, "sc1": 0.015}
EBS_GP3_FREE_IOPS = 3000
EBS_GP3_PER_THROUGHPUT_USD = 0.04  # per MB/s above 125

MSK_BROKER_HOURLY_USD: dict[str, float] = {
    "kafka.t3.small": 0.0456,
    "kafka.m5.large": 0.21,
    "kafka.m5.xlarge": 0.42,
    "kafka.m5.2xlarge": 0.84,
    "kafka.m5.4xlarge": 1.68,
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
    "db.t3.micro": 0.017,
    "db.t3.small": 0.034,
    "db.t3.medium": 0.068,
    "db.t3.large": 0.136,
    "db.m5.large": 0.171,
    "db.m5.xlarge": 0.342,
    "db.m5.2xlarge": 0.684,
    "db.m5.4xlarge": 1.368,
    "db.r5.large": 0.29,
    "db.r5.xlarge": 0.58,
    "db.r5.2xlarge": 1.16,
    "db.r5.4xlarge": 2.32,
}

# Managed data services, per node-hour
REDSHIFT_HOURLY_USD: dict[str, float] = {
    "dc2.large": 0.25,
    "dc2.8xlarge": 4.80,
    "ra3.xlplus": 1.086,
    "ra3.4xlarge": 3.26,
    "ra3.16xlarge": 13.04,
}

ELASTICACHE_HOURLY_USD: dict[str, float] = {
    "cache.t3.micro": 0.017,
    "cache.t3.small": 0.034,
    "cache.t3.medium": 0.068,
    "cache.m5.large": 0.156,
    "cache.m5.xlarge": 0.311,
    "cache.m5.2xlarge": 0.623,
    "cache.r5.large": 0.216,
    "cache.r5.xlarge": 0.431,
    "cache.r5.2xlarge": 0.862,
    "cache.r5.4xlarge": 1.724,
    "cache.r6g.large": 0.206,
    "cache.r6g.xlarge": 0.411,
    "cache.r6g.2xlarge": 0.822,
}

OPENSEARCH_HOURLY_USD: dict[str, float] = {
    "t3.small.search": 0.036,
    "t3.medium.search": 0.073,
    "m5.large.search": 0.142,
    "m5.xlarge.search": 0.283,
    "m5.2xlarge.search": 0.567,
    "r5.large.search": 0.167,
    "r5.xlarge.search": 0.334,
    "r5.2xlarge.search": 0.668,
    "r5.4xlarge.search": 1.336,
}

# Lambda provisioned concurrency is billed per GB-hour whether or not the function is invoked
LAMBDA_PROVISIONED_GB_HOURLY_USD = 0.015
FARGATE_VCPU_HOURLY_USD = 0.04048
FARGATE_GB_HOURLY_USD = 0.004445

NAT_GATEWAY_HOURLY_USD = 0.045
NAT_GATEWAY_PER_GB_USD = 0.045
ALB_HOURLY_USD = 0.0225
EIP_IDLE_HOURLY_USD = 0.005
EBS_GP2_PER_GB_USD = 0.10
EBS_GP3_PER_GB_USD = 0.08
CW_LOGS_INGEST_PER_GB_USD = 0.50


def usd_to_inr(usd: float) -> float:
    """Convert USD amount to INR rounded to nearest rupee."""
    return round(usd * USD_TO_INR, 2)
