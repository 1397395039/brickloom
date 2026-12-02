import { z } from 'zod';

export const PreflightStatusSchema = z.enum(['passed', 'warning', 'blocker']);
export type PreflightStatus = z.infer<typeof PreflightStatusSchema>;

export const PreflightCategorySchema = z.enum(['schema', 'routing', 'assets', 'api', 'h5-wcag']);
export type PreflightCategory = z.infer<typeof PreflightCategorySchema>;

export const PreflightCheckItemSchema = z.object({
  id: z.string(),
  category: PreflightCategorySchema,
  title: z.string(),
  status: PreflightStatusSchema,
  detail: z.string(),
  pageId: z.string().optional(),
  blockId: z.string().optional(),
  fixHint: z.string().optional(),
});
export type PreflightCheckItem = z.infer<typeof PreflightCheckItemSchema>;

export const PreflightReportSchema = z.object({
  passed: z.boolean(),
  canPublish: z.boolean(),
  score: z.number().int().min(0).max(100),
  blockerCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
  checks: z.array(PreflightCheckItemSchema),
  checkedAt: z.string(),
});
export type PreflightReport = z.infer<typeof PreflightReportSchema>;

export const DeployProviderIdSchema = z.enum([
  'local',
  'cloudflare-pages',
  'vercel',
  'netlify',
  'oss',
]);
export type DeployProviderId = z.infer<typeof DeployProviderIdSchema>;

export const DeployProviderInfoSchema = z.object({
  id: DeployProviderIdSchema,
  displayName: z.string(),
  description: z.string(),
  configured: z.boolean(),
  requiredEnvVars: z.array(z.string()).default([]),
  supportsRollback: z.boolean().default(true),
});
export type DeployProviderInfo = z.infer<typeof DeployProviderInfoSchema>;

export const DeploymentPreflightSummarySchema = z.object({
  passed: z.boolean(),
  score: z.number().int().min(0).max(100),
  blockerCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
});
export type DeploymentPreflightSummary = z.infer<typeof DeploymentPreflightSummarySchema>;

export const DeploymentVersionSchema = z.object({
  versionId: z.string(),
  versionNumber: z.number().int().positive(),
  siteId: z.string(),
  slug: z.string(),
  shortCode: z.string(),
  provider: DeployProviderIdSchema,
  providerDeploymentId: z.string().optional(),
  url: z.string(),
  shortUrl: z.string(),
  qrUrl: z.string(),
  versionUrl: z.string(),
  note: z.string().default(''),
  pageTitle: z.string(),
  blockCount: z.number().int().nonnegative(),
  customBricksUsed: z.array(z.string()).default([]),
  preflightSummary: DeploymentPreflightSummarySchema,
  assetCount: z.number().int().nonnegative().default(0),
  totalBytes: z.number().int().nonnegative().default(0),
  createdAt: z.string(),
});
export type DeploymentVersion = z.infer<typeof DeploymentVersionSchema>;

export const DeployedSiteSchema = z.object({
  siteId: z.string(),
  slug: z.string(),
  shortCode: z.string(),
  title: z.string(),
  activeVersionId: z.string(),
  activeProvider: DeployProviderIdSchema.default('local'),
  liveUrl: z.string(),
  shortUrl: z.string(),
  qrUrl: z.string(),
  visits: z.number().int().nonnegative().default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
  versions: z.array(DeploymentVersionSchema).default([]),
});
export type DeployedSite = z.infer<typeof DeployedSiteSchema>;
