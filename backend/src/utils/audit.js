const prisma = require('../config/prisma');

/**
 * Writes one audit entry: who (actorId), what (action), to what (targetType + targetId), and when
 * (createdAt, set by the database). `metadata` keeps a human-readable snapshot such as the title of
 * something that may later be deleted. Pass a transaction client as `client` to make the entry part
 * of the same transaction as the change it records.
 */
function recordAudit({ actorId, action, targetType, targetId, metadata }, client = prisma) {
  return client.auditLog.create({
    data: { actorId, action, targetType, targetId, ...(metadata ? { metadata } : {}) },
  });
}

const truncate = (text, n = 60) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/**
 * Turns `{ type, id }` pairs into readable names, using one query per type (never one per row).
 * Returns a Map keyed `"TYPE:id"`; targets that no longer exist are simply absent from it.
 * Understands both audit target types and report target types.
 */
async function resolveTargetLabels(items) {
  const idsByKind = {};
  for (const { type, id } of items) {
    if (!type || !id) continue;
    (idsByKind[type] ||= new Set()).add(id);
  }
  const ids = (type) => [...(idsByKind[type] || [])];
  const labels = new Map();
  const put = (type, id, label) => labels.set(`${type}:${id}`, label);

  const queries = [];
  if (idsByKind.USER) {
    queries.push(
      prisma.user.findMany({ where: { id: { in: ids('USER') } }, select: { id: true, name: true, email: true } })
        .then((rows) => rows.forEach((u) => put('USER', u.id, `${u.name} (${u.email})`)))
    );
  }
  for (const type of ['MENTOR_PROFILE', 'MENTOR']) {
    if (idsByKind[type]) {
      queries.push(
        prisma.mentorProfile.findMany({ where: { id: { in: ids(type) } }, select: { id: true, user: { select: { name: true } } } })
          .then((rows) => rows.forEach((m) => put(type, m.id, m.user.name)))
      );
    }
  }
  if (idsByKind.RESOURCE) {
    queries.push(
      prisma.resource.findMany({ where: { id: { in: ids('RESOURCE') } }, select: { id: true, title: true } })
        .then((rows) => rows.forEach((r) => put('RESOURCE', r.id, r.title)))
    );
  }
  if (idsByKind.BUSINESS_IDEA) {
    queries.push(
      prisma.businessIdea.findMany({ where: { id: { in: ids('BUSINESS_IDEA') } }, select: { id: true, title: true } })
        .then((rows) => rows.forEach((r) => put('BUSINESS_IDEA', r.id, r.title)))
    );
  }
  if (idsByKind.ROADMAP) {
    queries.push(
      prisma.roadmap.findMany({ where: { id: { in: ids('ROADMAP') } }, select: { id: true, title: true } })
        .then((rows) => rows.forEach((r) => put('ROADMAP', r.id, r.title)))
    );
  }
  if (idsByKind.QUESTION) {
    queries.push(
      prisma.question.findMany({ where: { id: { in: ids('QUESTION') } }, select: { id: true, title: true } })
        .then((rows) => rows.forEach((r) => put('QUESTION', r.id, r.title)))
    );
  }
  if (idsByKind.REPORT) {
    queries.push(
      prisma.report.findMany({ where: { id: { in: ids('REPORT') } }, select: { id: true, targetType: true, reason: true } })
        .then((rows) => rows.forEach((r) => put('REPORT', r.id, `${r.targetType.toLowerCase()} report: ${truncate(r.reason, 50)}`)))
    );
  }
  await Promise.all(queries);
  return labels;
}

module.exports = { recordAudit, resolveTargetLabels };
