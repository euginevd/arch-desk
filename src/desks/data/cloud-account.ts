// Demo AWS account for cloud-desk. Entirely made up: no real account, names or data.
import type { Severity } from '../types';

export const account = {
  id: 'acme-prod',
  label: 'acme-prod (demo)',
  accountId: '111122223333',
  region: 'ap-southeast-2',
  workload: 'Customer portal with an AI support agent on Bedrock',
};

export const inventory: Record<string, { count: number; summary: string }> = {
  s3: { count: 14, summary: '14 buckets: app assets, invoices archive, logs, backups, RAG documents' },
  iam: { count: 37, summary: '9 users, 21 roles, 7 customer-managed policies' },
  network: { count: 23, summary: '2 VPCs, 18 security groups, 3 internet-facing load balancers' },
  logging: { count: 3, summary: 'CloudTrail (1 trail), CloudWatch log groups, Config recorder off' },
  database: { count: 2, summary: 'RDS PostgreSQL (orders), DynamoDB (sessions)' },
  ai: { count: 4, summary: 'Bedrock agent, knowledge base, 2 Lambda tool functions' },
};

export type Finding = {
  id: string;
  service: keyof typeof inventory;
  severity: Severity;
  resource: string;
  title: string;
  evidence: string;
  why: string;
  terraform: string;
  prevent: string;
};

export const findings: Finding[] = [
  {
    id: 'S3-01', service: 's3', severity: 'critical', resource: 'acme-invoices-archive',
    title: 'Invoice archive bucket is publicly readable',
    evidence: 'Bucket policy grants s3:GetObject to Principal "*"; Block Public Access is off at bucket and account level',
    why: 'Anyone with an object URL can download customer invoices, which is a notifiable data breach.',
    terraform: `resource "aws_s3_bucket_public_access_block" "invoices" {\n  bucket                  = aws_s3_bucket.invoices.id\n  block_public_acls       = true\n  block_public_policy     = true\n  ignore_public_acls      = true\n  restrict_public_buckets = true\n}`,
    prevent: 'Turn on account-level Block Public Access and add an SCP that denies s3:PutBucketPolicy with public principals.',
  },
  {
    id: 'S3-02', service: 's3', severity: 'medium', resource: 'acme-rag-documents',
    title: 'RAG document bucket uses S3-managed keys, no access logging',
    evidence: 'SSE-S3 encryption; server access logging disabled',
    why: 'The AI agent reads from this bucket, so you cannot show who accessed source documents or revoke key access.',
    terraform: `resource "aws_s3_bucket_server_side_encryption_configuration" "rag" {\n  bucket = aws_s3_bucket.rag.id\n  rule {\n    apply_server_side_encryption_by_default {\n      sse_algorithm     = "aws:kms"\n      kms_master_key_id = aws_kms_key.rag.arn\n    }\n  }\n}`,
    prevent: 'Make KMS encryption and access logging part of the bucket module defaults.',
  },
  {
    id: 'IAM-01', service: 'iam', severity: 'critical', resource: 'user/ci-deploy',
    title: 'CI user has AdministratorAccess and a 412-day-old access key',
    evidence: 'Long-lived access key last rotated 412 days ago; AdministratorAccess attached directly',
    why: 'One leaked pipeline secret gives full control of the account.',
    terraform: `resource "aws_iam_role" "ci_deploy" {\n  name               = "ci-deploy"\n  assume_role_policy = data.aws_iam_policy_document.github_oidc.json\n}\n# then delete aws_iam_access_key.ci_deploy and the IAM user`,
    prevent: 'Use GitHub OIDC roles scoped to the deploy actions; alert on any new IAM access keys.',
  },
  {
    id: 'IAM-02', service: 'iam', severity: 'high', resource: 'role/bedrock-agent-role',
    title: 'AI agent role can read and write every S3 bucket',
    evidence: 'Inline policy allows s3:* and bedrock:* on Resource "*"',
    why: 'A prompt-injected agent could read the invoice archive or overwrite backups. The agent has more power than its job needs.',
    terraform: `data "aws_iam_policy_document" "agent" {\n  statement {\n    actions   = ["s3:GetObject"]\n    resources = ["\${aws_s3_bucket.rag.arn}/*"]\n  }\n  statement {\n    actions   = ["bedrock:InvokeModel"]\n    resources = [var.model_arn]\n  }\n}`,
    prevent: 'Treat each agent as a privileged identity: one role per agent, scoped to its tools, reviewed like any admin role.',
  },
  {
    id: 'IAM-03', service: 'iam', severity: 'high', resource: 'root',
    title: 'Root user has no MFA',
    evidence: 'Root account MFA not enabled; root password last used 63 days ago',
    why: 'Root bypasses every other control in the account.',
    terraform: '# Root MFA is set in the console, not Terraform. Enable a hardware key, then\n# alert on root sign-in with an EventBridge rule on ConsoleLogin where userIdentity.type = "Root".',
    prevent: 'Use AWS Organizations to manage root credentials centrally and alert on any root use.',
  },
  {
    id: 'NET-01', service: 'network', severity: 'high', resource: 'sg-0legacyadmin',
    title: 'Security group opens SSH and RDP to the internet',
    evidence: 'Inbound 0.0.0.0/0 on ports 22 and 3389; attached to 2 running instances',
    why: 'Exposed admin ports are among the first things attackers scan for.',
    terraform: `resource "aws_vpc_security_group_ingress_rule" "ssh" {\n  security_group_id = aws_security_group.admin.id\n  cidr_ipv4         = var.admin_cidr  # not 0.0.0.0/0\n  from_port         = 22\n  to_port           = 22\n  ip_protocol       = "tcp"\n}`,
    prevent: 'Use SSM Session Manager instead of open admin ports; block 0.0.0.0/0 on 22 and 3389 with AWS Config rules.',
  },
  {
    id: 'LOG-01', service: 'logging', severity: 'medium', resource: 'trail/main',
    title: 'CloudTrail is single-region with no log file validation',
    evidence: 'IsMultiRegionTrail false; LogFileValidationEnabled false',
    why: 'Activity in other regions goes unseen, and logs could be altered without detection.',
    terraform: `resource "aws_cloudtrail" "main" {\n  name                       = "main"\n  s3_bucket_name             = aws_s3_bucket.trail.id\n  is_multi_region_trail      = true\n  enable_log_file_validation = true\n}`,
    prevent: 'Run an organisation trail from a dedicated logging account.',
  },
  {
    id: 'DB-01', service: 'database', severity: 'high', resource: 'rds/acme-orders-db',
    title: 'Orders database is not encrypted at rest',
    evidence: 'StorageEncrypted false; automated backups kept 1 day',
    why: 'Customer order data and its snapshots are stored unencrypted, which most enterprise questionnaires fail outright.',
    terraform: `resource "aws_db_instance" "orders" {\n  # encryption needs a new instance: restore an encrypted snapshot copy\n  storage_encrypted       = true\n  kms_key_id              = aws_kms_key.db.arn\n  backup_retention_period = 14\n}`,
    prevent: 'Enforce encryption with an SCP condition on rds:CreateDBInstance.',
  },
  {
    id: 'AI-01', service: 'ai', severity: 'high', resource: 'bedrock/agent/support-agent',
    title: 'Support agent has no Bedrock guardrail attached',
    evidence: 'No guardrail configured; agent can call refund and account-lookup tools',
    why: 'Nothing filters prompt injection or stops the agent revealing other customers\' data.',
    terraform: `resource "aws_bedrock_guardrail" "support" {\n  name                      = "support-agent"\n  blocked_input_messaging   = "Sorry, I can't help with that."\n  blocked_outputs_messaging = "Sorry, I can't help with that."\n  content_policy_config {\n    filters_config {\n      type            = "PROMPT_ATTACK"\n      input_strength  = "HIGH"\n      output_strength = "NONE"\n    }\n  }\n}`,
    prevent: 'Make a guardrail a required input of the agent module, so no agent ships without one.',
  },
  {
    id: 'AI-02', service: 'ai', severity: 'medium', resource: 'bedrock/logging',
    title: 'Model invocation logging is off',
    evidence: 'Bedrock model invocation logging not configured in ap-southeast-2',
    why: 'You cannot investigate what the agent was asked or what it answered after an incident.',
    terraform: `resource "aws_bedrock_model_invocation_logging_configuration" "main" {\n  logging_config {\n    text_data_delivery_enabled = true\n    cloudwatch_config {\n      log_group_name = aws_cloudwatch_log_group.bedrock.name\n      role_arn       = aws_iam_role.bedrock_logging.arn\n    }\n  }\n}`,
    prevent: 'Turn logging on in every region from the landing zone baseline.',
  },
  {
    id: 'S3-03', service: 's3', severity: 'low', resource: 'acme-backups',
    title: 'Backup bucket has versioning off',
    evidence: 'Versioning Suspended; no Object Lock',
    why: 'Ransomware or a bad script could overwrite backups with no way back.',
    terraform: `resource "aws_s3_bucket_versioning" "backups" {\n  bucket = aws_s3_bucket.backups.id\n  versioning_configuration { status = "Enabled" }\n}`,
    prevent: 'Use AWS Backup with a vault lock for anything you would need to restore.',
  },
];

export const severityWeight: Record<Severity, number> = { critical: 15, high: 8, medium: 4, low: 2 };
