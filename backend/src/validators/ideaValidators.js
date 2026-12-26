const { z } = require('zod');
const { MAX_PAGE, MAX_ITEMS } = require('./common');

/**
 * Query-string boolean. `z.coerce.boolean()` is unsafe here because it uses
 * JS truthiness, so the string "false" would become true.
 */
// A default on a field that has a transform must be the value AFTER the transform (Zod 4 returns it as is):
// `.default('false')` would hand the controller the string 'false', which is truthy.
const queryBoolean = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const ideaQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  category: z.string().trim().optional(),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).optional(),
  search: z.string().trim().optional(),
  recommended: queryBoolean.optional().default(false),
  // Admins only: also list unpublished (draft) ideas. Ignored for everyone else.
  includeDrafts: queryBoolean.optional().default(false),
});

// The fields of an idea, with no defaults. Creating adds defaults (below); updating must not, because a field
// that is missing from a PATCH has to be left alone. (Zod 4 applies defaults even inside `.partial()`, so building
// the update schema from the create schema would reset isPublished and wipe an idea's skills and interests.)
const ideaFields = {
  title: z.string().trim().min(3).max(150),
  summary: z.string().trim().min(10).max(300),
  description: z.string().trim().min(20),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  estimatedCostMin: z.number().int().min(0),
  estimatedCostMax: z.number().int().min(0),
  timeToLaunchDays: z.number().int().min(1),
  category: z.string().trim().min(2).max(60),
  skillIds: z.array(z.object({ skillId: z.string().uuid(), weight: z.number().int().min(1).max(5).default(3) })).max(MAX_ITEMS),
  interestIds: z.array(z.string().uuid()).max(MAX_ITEMS),
  isPublished: z.boolean(),
};

const createIdeaBaseSchema = z.object({
  ...ideaFields,
  timeToLaunchDays: ideaFields.timeToLaunchDays.default(30),
  skillIds: ideaFields.skillIds.default([]),
  interestIds: ideaFields.interestIds.default([]),
  isPublished: ideaFields.isPublished.default(true),
});

const createIdeaSchema = createIdeaBaseSchema.refine((data) => data.estimatedCostMax >= data.estimatedCostMin, {
  message: 'estimatedCostMax must be greater than or equal to estimatedCostMin',
  path: ['estimatedCostMax'],
});

const updateIdeaSchema = z.object(ideaFields).partial().refine((data) => {
  if (data.estimatedCostMax !== undefined && data.estimatedCostMin !== undefined) {
    return data.estimatedCostMax >= data.estimatedCostMin;
  }
  return true;
}, {
  message: 'estimatedCostMax must be greater than or equal to estimatedCostMin',
  path: ['estimatedCostMax'],
});

const roadmapStepSchema = z.object({
  // Present when editing an existing step, so its learners' progress is preserved.
  id: z.string().uuid().optional(),
  order: z.number().int().min(1),
  phase: z.enum(['VALIDATION', 'SKILLS_TOOLS', 'LEGAL', 'COST', 'MARKETING', 'LAUNCH']),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(10),
  estDays: z.number().int().min(1).default(3),
});

const createRoadmapSchema = z.object({
  title: z.string().trim().min(3).max(150),
  steps: z
    .array(roadmapStepSchema)
    .min(1, 'A roadmap must have at least one step')
    .max(MAX_ITEMS, 'A roadmap can have at most 200 steps')
    .refine((steps) => new Set(steps.map((s) => s.order)).size === steps.length, {
      message: 'Each step must have a unique order',
    }),
});

const updateStepProgressSchema = z.object({
  isComplete: z.boolean(),
});

module.exports = {
  ideaQuerySchema,
  createIdeaSchema,
  updateIdeaSchema,
  createRoadmapSchema,
  roadmapStepSchema,
  updateStepProgressSchema,
};
