import { z } from "zod";
import { TestProfileEnum } from "./common.js";

export const HttpMethodEnum = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]);
export type HttpMethod = z.infer<typeof HttpMethodEnum>;

export const ScenarioStepSchema = z.object({
  name: z.string().min(1),
  method: HttpMethodEnum.default("GET"),
  path: z.string().startsWith("/", "Path must start with '/'"),
  headers: z.record(z.string()).optional(),
  body: z.string().optional(),
  weight: z.number().int().min(1).max(100).default(1)
});
export type ScenarioStep = z.infer<typeof ScenarioStepSchema>;

export const LoadProfileSchema = z.object({
  virtualUsers: z.number().int().min(1).max(100, "MVP virtual users capped at 100"),
  durationSeconds: z.number().int().min(5).max(600, "MVP duration capped at 600s (10 min)"),
  rampUpSeconds: z.number().int().min(0).max(120).default(10),
  targetRps: z.number().int().min(1).max(500).optional(),
  timeoutMs: z.number().int().min(500).max(30000).default(5000)
});
export type LoadProfile = z.infer<typeof LoadProfileSchema>;

export const ThresholdsSchema = z.object({
  maxP95Ms: z.number().int().min(10).max(30000).default(2000),
  maxP99Ms: z.number().int().min(10).max(60000).default(5000),
  maxErrorRate: z.number().min(0).max(1).default(0.01), // 1%
  minRps: z.number().min(0).optional()
});
export type Thresholds = z.infer<typeof ThresholdsSchema>;

export const SafetyLimitsSchema = z.object({
  maxVirtualUsers: z.number().int().max(100).default(50),
  maxDurationSeconds: z.number().int().max(600).default(300),
  allowRedirects: z.boolean().default(false)
});
export type SafetyLimits = z.infer<typeof SafetyLimitsSchema>;

export const CreateTestPlanSchema = z.object({
  projectId: z.string(),
  name: z.string().min(2, "Plan name must be at least 2 characters").max(100),
  profile: TestProfileEnum.default("smoke"),
  scenarios: z.array(ScenarioStepSchema).min(1, "At least one scenario step required"),
  loadProfile: LoadProfileSchema,
  thresholds: ThresholdsSchema,
  safetyLimits: SafetyLimitsSchema.optional()
});
export type CreateTestPlanInput = z.infer<typeof CreateTestPlanSchema>;

export const UpdateTestPlanSchema = z.object({
  id: z.string(),
  name: z.string().min(2, "Plan name must be at least 2 characters").max(100).optional(),
  profile: TestProfileEnum.optional(),
  scenarios: z.array(ScenarioStepSchema).min(1).optional(),
  loadProfile: LoadProfileSchema.optional(),
  thresholds: ThresholdsSchema.optional(),
  safetyLimits: SafetyLimitsSchema.optional()
});
export type UpdateTestPlanInput = z.infer<typeof UpdateTestPlanSchema>;

// Defined without zod so browsers can import the presets on their own.
export { PresetDefinitions } from "../presets.js";
