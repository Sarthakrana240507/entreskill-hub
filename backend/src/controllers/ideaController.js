const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError } = require('../utils/errors');
const { getRankedRecommendations } = require('../utils/recommendationEngine');
const { recordAudit } = require('../utils/audit');

function slugify(title) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Unpublished (draft) ideas are visible to admins only. */
function canViewIdea(idea, user) {
  return idea.isPublished || user?.role === 'ADMIN';
}

/**
 * GET /api/v1/ideas
 * Public listing with filters. If `recommended=true` and the caller is
 * authenticated, results are personalized and ranked by match score.
 */
/**
 * For a signed-in caller, mark which of these ideas they have saved (one query for the whole page).
 * Visitors get the ideas unchanged. Without this the "Saved" state is lost whenever a list is reloaded.
 */
async function withBookmarkFlags(ideas, user) {
  if (!user || ideas.length === 0) return ideas;
  const saved = await prisma.bookmark.findMany({
    where: { userId: user.id, businessIdeaId: { in: ideas.map((i) => i.id) } },
    select: { businessIdeaId: true },
  });
  const savedIds = new Set(saved.map((b) => b.businessIdeaId));
  return ideas.map((i) => ({ ...i, isBookmarked: savedIds.has(i.id) }));
}

const listIdeas = asyncHandler(async (req, res) => {
  const { page, limit, category, difficulty, search, recommended, includeDrafts } = req.query;

  if (recommended && req.user) {
    const ranked = await getRankedRecommendations(req.user.id, { category, difficulty, search });
    const total = ranked.length;
    const ideas = await withBookmarkFlags(ranked.slice((page - 1) * limit, page * limit), req.user);
    return res.status(200).json({
      success: true,
      data: { ideas, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), personalized: true } },
    });
  }

  const where = {
    // Drafts are listed only when an admin asks for them; for anyone else the flag does nothing.
    ...(includeDrafts && req.user?.role === 'ADMIN' ? {} : { isPublished: true }),
    ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { summary: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.businessIdea.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: { ideaSkills: { include: { skill: true } } },
    }),
    prisma.businessIdea.count({ where }),
  ]);
  const ideas = await withBookmarkFlags(rows, req.user);

  res.status(200).json({
    success: true,
    data: { ideas, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

/**
 * GET /api/v1/ideas/:id
 */
const getIdea = asyncHandler(async (req, res) => {
  const idea = await prisma.businessIdea.findUnique({
    where: { id: req.params.id },
    include: {
      ideaSkills: { include: { skill: true } },
      ideaInterests: { include: { interest: true } },
      roadmap: { include: { steps: { orderBy: { order: 'asc' } } } },
      resources: { where: { status: 'APPROVED' } },
    },
  });

  if (!idea || !canViewIdea(idea, req.user)) throw new NotFoundError('Business idea not found');

  let isBookmarked = false;
  if (req.user) {
    const bookmark = await prisma.bookmark.findUnique({
      where: { userId_businessIdeaId: { userId: req.user.id, businessIdeaId: idea.id } },
    });
    isBookmarked = Boolean(bookmark);
  }

  res.status(200).json({ success: true, data: { idea: { ...idea, isBookmarked } } });
});

/**
 * POST /api/v1/ideas — Admin only
 */
const createIdea = asyncHandler(async (req, res) => {
  const { skillIds, interestIds, ...fields } = req.body;
  let slug = slugify(fields.title);

  const existingSlug = await prisma.businessIdea.findUnique({ where: { slug } });
  if (existingSlug) slug = `${slug}-${Date.now().toString(36)}`;

  const idea = await prisma.businessIdea.create({
    data: {
      ...fields,
      slug,
      createdById: req.user.id,
      ideaSkills: { create: skillIds.map((s) => ({ skillId: s.skillId, weight: s.weight })) },
      ideaInterests: { create: interestIds.map((interestId) => ({ interestId })) },
    },
    include: { ideaSkills: true, ideaInterests: true },
  });

  await recordAudit({
    actorId: req.user.id,
    action: 'IDEA_CREATED',
    targetType: 'BUSINESS_IDEA',
    targetId: idea.id,
    metadata: { title: idea.title, published: idea.isPublished },
  });

  res.status(201).json({ success: true, data: { idea } });
});

/**
 * PATCH /api/v1/ideas/:id — Admin only
 */
const updateIdea = asyncHandler(async (req, res) => {
  const { skillIds, interestIds, ...fields } = req.body;

  const idea = await prisma.$transaction(async (tx) => {
    const updated = await tx.businessIdea.update({ where: { id: req.params.id }, data: fields });

    if (Array.isArray(skillIds)) {
      await tx.ideaSkill.deleteMany({ where: { businessIdeaId: updated.id } });
      if (skillIds.length) {
        await tx.ideaSkill.createMany({
          data: skillIds.map((s) => ({ businessIdeaId: updated.id, skillId: s.skillId, weight: s.weight })),
        });
      }
    }

    if (Array.isArray(interestIds)) {
      await tx.ideaInterest.deleteMany({ where: { businessIdeaId: updated.id } });
      if (interestIds.length) {
        await tx.ideaInterest.createMany({
          data: interestIds.map((interestId) => ({ businessIdeaId: updated.id, interestId })),
        });
      }
    }

    return tx.businessIdea.findUnique({ where: { id: updated.id }, include: { ideaSkills: true, ideaInterests: true } });
  });

  const changed = [...Object.keys(fields), ...(Array.isArray(skillIds) ? ['skills'] : []), ...(Array.isArray(interestIds) ? ['interests'] : [])];
  await recordAudit({
    actorId: req.user.id,
    action: 'IDEA_UPDATED',
    targetType: 'BUSINESS_IDEA',
    targetId: idea.id,
    metadata: { title: idea.title, changed, published: idea.isPublished },
  });

  res.status(200).json({ success: true, data: { idea } });
});

/**
 * DELETE /api/v1/ideas/:id — Admin only
 */
const deleteIdea = asyncHandler(async (req, res) => {
  const idea = await prisma.businessIdea.findUnique({ where: { id: req.params.id }, select: { id: true, title: true } });
  if (!idea) throw new NotFoundError('Business idea not found');

  await prisma.businessIdea.delete({ where: { id: idea.id } });
  await recordAudit({
    actorId: req.user.id,
    action: 'IDEA_DELETED',
    targetType: 'BUSINESS_IDEA',
    targetId: idea.id,
    metadata: { title: idea.title },
  });
  res.status(200).json({ success: true, data: { message: 'Business idea deleted' } });
});

/**
 * POST /api/v1/ideas/:id/bookmark — toggles bookmark for the caller
 */
const toggleBookmark = asyncHandler(async (req, res) => {
  const ideaId = req.params.id;

  const idea = await prisma.businessIdea.findUnique({ where: { id: ideaId } });
  if (!idea || !canViewIdea(idea, req.user)) throw new NotFoundError('Business idea not found');

  // Delete first and look at the count: a double-click sends two requests at once, and a read-then-write
  // here made one of them fail with a duplicate-key or record-not-found error.
  const removed = await prisma.bookmark.deleteMany({ where: { userId: req.user.id, businessIdeaId: ideaId } });
  if (removed.count > 0) return res.status(200).json({ success: true, data: { bookmarked: false } });

  try {
    await prisma.bookmark.create({ data: { userId: req.user.id, businessIdeaId: ideaId } });
  } catch (err) {
    if (err.code !== 'P2002') throw err;
    // A simultaneous request saved it first; the idea is bookmarked, which is what this caller wanted.
    return res.status(200).json({ success: true, data: { bookmarked: true } });
  }
  res.status(201).json({ success: true, data: { bookmarked: true } });
});

/**
 * GET /api/v1/ideas/bookmarks/mine
 */
const listMyBookmarks = asyncHandler(async (req, res) => {
  const bookmarks = await prisma.bookmark.findMany({
    where: { userId: req.user.id },
    include: { businessIdea: true },
    orderBy: { createdAt: 'desc' },
  });
  res.status(200).json({ success: true, data: { bookmarks } });
});

module.exports = {
  listIdeas,
  getIdea,
  createIdea,
  updateIdea,
  deleteIdea,
  toggleBookmark,
  listMyBookmarks,
};