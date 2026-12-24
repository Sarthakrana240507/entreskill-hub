const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { NotFoundError, ConflictError, ForbiddenError, BadRequestError } = require('../utils/errors');
const { recordAudit } = require('../utils/audit');

/**
 * POST /api/v1/mentors/apply
 * A logged-in account submits a mentor application; it stays PENDING until an admin reviews it.
 * A REJECTED applicant may apply again (the same profile goes back to PENDING with the new details).
 * Pending, approved and suspended profiles cannot be replaced.
 */
const applyAsMentor = asyncHandler(async (req, res) => {
  const existing = await prisma.mentorProfile.findUnique({ where: { userId: req.user.id } });
  if (existing && existing.status !== 'REJECTED') {
    const reasons = {
      PENDING: 'Your mentor application is already waiting for review',
      APPROVED: 'You are already an approved mentor',
      SUSPENDED: 'Your mentor profile is suspended. Please contact an administrator',
    };
    throw new ConflictError(reasons[existing.status]);
  }

  const { expertiseSkillIds, linkedinUrl, ...fields } = req.body;
  const include = { expertise: { include: { skill: true } } };

  if (!existing) {
    const profile = await prisma.mentorProfile.create({
      data: {
        userId: req.user.id,
        ...fields,
        linkedinUrl: linkedinUrl ?? null,
        status: 'PENDING',
        expertise: { create: expertiseSkillIds.map((skillId) => ({ skillId })) },
      },
      include,
    });
    return res.status(201).json({ success: true, data: { mentorProfile: profile } });
  }

  // Re-application after a rejection
  const profile = await prisma.$transaction(async (tx) => {
    await tx.mentorExpertise.deleteMany({ where: { mentorProfileId: existing.id } });
    return tx.mentorProfile.update({
      where: { id: existing.id },
      data: {
        ...fields,
        linkedinUrl: linkedinUrl ?? null,
        status: 'PENDING',
        rejectionReason: null,
        verifiedAt: null,
        expertise: { create: expertiseSkillIds.map((skillId) => ({ skillId })) },
      },
      include,
    });
  });
  return res.status(200).json({ success: true, data: { mentorProfile: profile } });
});

/**
 * GET /api/v1/mentors/me/application — the caller's own application (or null), so the UI can show its status.
 */
const getMyApplication = asyncHandler(async (req, res) => {
  const mentorProfile = await prisma.mentorProfile.findUnique({
    where: { userId: req.user.id },
    include: { expertise: { include: { skill: true } } },
  });
  res.status(200).json({ success: true, data: { mentorProfile } });
});

/**
 * GET /api/v1/mentors
 * Public directory — only APPROVED mentors are listed.
 */
const listMentors = asyncHandler(async (req, res) => {
  const { skillId, page, limit } = req.query;

  const where = {
    status: 'APPROVED',
    ...(skillId ? { expertise: { some: { skillId } } } : {}),
  };

  const [mentors, total] = await Promise.all([
    prisma.mentorProfile.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      include: {
        user: { select: { id: true, name: true, avatarUrl: true } },
        expertise: { include: { skill: true } },
      },
      orderBy: [{ yearsExperience: 'desc' }, { id: 'asc' }],
    }),
    prisma.mentorProfile.count({ where }),
  ]);

  res.status(200).json({
    success: true,
    data: { mentors, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

/**
 * GET /api/v1/mentors/:id
 */
const getMentor = asyncHandler(async (req, res) => {
  const mentor = await prisma.mentorProfile.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: { id: true, name: true, avatarUrl: true, createdAt: true } },
      expertise: { include: { skill: true } },
    },
  });
  if (!mentor || mentor.status !== 'APPROVED') throw new NotFoundError('Mentor not found');
  res.status(200).json({ success: true, data: { mentor } });
});

/**
 * GET /api/v1/mentors/applications?status=PENDING|APPROVED|REJECTED|SUSPENDED — Admin only
 * (GET /mentors/applications/pending is kept as the PENDING shortcut.)
 */
const listApplications = asyncHandler(async (req, res) => {
  const status = req.query.status || 'PENDING';
  const applications = await prisma.mentorProfile.findMany({
    where: { status },
    include: { user: { select: { id: true, name: true, email: true } }, expertise: { include: { skill: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.status(200).json({ success: true, data: { applications } });
});

const listPendingApplications = (req, res, next) => {
  req.query = { ...req.query, status: 'PENDING' };
  return listApplications(req, res, next);
};

const REVIEW_NOTIFICATIONS = {
  APPROVED: {
    title: 'Mentor application approved',
    body: () => 'Congratulations! Your mentor application has been approved. You can now appear in the mentor directory.',
  },
  REJECTED: {
    title: 'Mentor application update',
    body: (reason) => `Your mentor application was not approved. Reason: ${reason}. You are welcome to apply again.`,
  },
  SUSPENDED: {
    title: 'Mentor profile suspended',
    body: (reason) => `Your mentor profile has been suspended. Reason: ${reason}`,
  },
};

/**
 * PATCH /api/v1/mentors/:id/review — Admin only: approve, reject or suspend a mentor.
 * The status change, the role change, the audit entry and the notification succeed or fail together.
 */
const reviewMentorApplication = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.body;

  const mentor = await prisma.$transaction(async (tx) => {
    const current = await tx.mentorProfile.findUnique({ where: { id: req.params.id } });
    if (!current) throw new NotFoundError('Mentor application not found');
    if (current.status === status) throw new ConflictError(`This mentor is already ${status.toLowerCase()}`);
    if (status === 'SUSPENDED' && current.status !== 'APPROVED') {
      throw new ConflictError('Only an approved mentor can be suspended');
    }

    const updated = await tx.mentorProfile.update({
      where: { id: current.id },
      data: {
        status,
        verifiedAt: status === 'APPROVED' ? new Date() : null,
        rejectionReason: status === 'APPROVED' ? null : rejectionReason,
      },
    });

    // The MENTOR role is granted by approval and removed by rejection or suspension. Admin accounts
    // are never touched. (Auth reads the role from the DB per request, so it applies at once.)
    const owner = await tx.user.findUnique({ where: { id: updated.userId }, select: { role: true } });
    if (owner && owner.role !== 'ADMIN') {
      await tx.user.update({ where: { id: updated.userId }, data: { role: status === 'APPROVED' ? 'MENTOR' : 'USER' } });
    }

    await recordAudit(
      {
        actorId: req.user.id,
        action: `MENTOR_${status}`,
        targetType: 'MENTOR_PROFILE',
        targetId: updated.id,
        metadata: rejectionReason ? { reason: rejectionReason } : undefined,
      },
      tx
    );

    const note = REVIEW_NOTIFICATIONS[status];
    await tx.notification.create({
      data: { userId: updated.userId, title: note.title, body: note.body(rejectionReason) },
    });

    return updated;
  });

  res.status(200).json({ success: true, data: { mentor } });
});

/**
 * GET /api/v1/mentors/me/mentees — Mentor dashboard: engagement across questions + sessions
 */
const getMyMenteeEngagement = asyncHandler(async (req, res) => {
  const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: req.user.id } });
  if (!mentorProfile) throw new NotFoundError('Mentor profile not found');

  const [questions, openQuestions, sessions] = await Promise.all([
    prisma.question.findMany({
      where: { mentorId: mentorProfile.id },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    // Questions nobody was asked in particular: any approved mentor may pick them up.
    prisma.question.findMany({
      where: { mentorId: null, answer: null, userId: { not: req.user.id } },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    prisma.mentorshipSession.findMany({
      where: { mentorId: mentorProfile.id },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { scheduledAt: 'desc' },
    }),
  ]);

  const uniqueMenteeIds = new Set([...questions.map((q) => q.userId), ...sessions.map((s) => s.userId)]);

  res.status(200).json({
    success: true,
    data: {
      totalMentees: uniqueMenteeIds.size,
      unansweredQuestions: questions.filter((q) => !q.answer).length,
      requestedSessions: sessions.filter((s) => s.status === 'REQUESTED').length,
      upcomingSessions: sessions.filter((s) => s.status === 'SCHEDULED' && s.scheduledAt > new Date()).length,
      questions,
      openQuestions,
      sessions,
    },
  });
});

// -------------------- Q&A --------------------

/**
 * POST /api/v1/questions — a signed-in user asks a question, optionally addressed to one approved mentor.
 */
const askQuestion = asyncHandler(async (req, res) => {
  let mentor = null;
  if (req.body.mentorId) {
    mentor = await prisma.mentorProfile.findUnique({ where: { id: req.body.mentorId } });
    if (!mentor || mentor.status !== 'APPROVED') throw new BadRequestError('Selected mentor is not available');
    if (mentor.userId === req.user.id) throw new BadRequestError('You cannot ask yourself a question');
  }

  const question = await prisma.question.create({ data: { userId: req.user.id, ...req.body } });

  if (mentor) {
    await prisma.notification.create({
      data: { userId: mentor.userId, title: 'New question for you', body: `${req.user.name} asked: "${question.title}"` },
    });
  }
  res.status(201).json({ success: true, data: { question } });
});

/**
 * GET /api/v1/questions/mine
 */
const listMyQuestions = asyncHandler(async (req, res) => {
  const questions = await prisma.question.findMany({
    where: { userId: req.user.id },
    include: { mentor: { include: { user: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' },
  });
  res.status(200).json({ success: true, data: { questions } });
});

/**
 * PATCH /api/v1/questions/:id/answer — an approved mentor answers a question addressed to them (or an unclaimed one)
 */
const answerQuestion = asyncHandler(async (req, res) => {
  const mentorProfile = await prisma.mentorProfile.findUnique({ where: { userId: req.user.id } });
  if (!mentorProfile || mentorProfile.status !== 'APPROVED') {
    throw new ForbiddenError('Only approved mentors can answer questions');
  }

  const question = await prisma.question.findUnique({ where: { id: req.params.id } });
  if (!question) throw new NotFoundError('Question not found');
  if (question.userId === req.user.id) throw new ForbiddenError('You cannot answer your own question');
  if (question.mentorId && question.mentorId !== mentorProfile.id) {
    throw new ForbiddenError('This question was directed at a different mentor');
  }

  // Claim the question atomically: the first answer is final. A plain update let two mentors (or a double click)
  // overwrite each other and send the asker a second "answered" notification.
  const claimed = await prisma.question.updateMany({
    where: { id: req.params.id, answer: null, OR: [{ mentorId: null }, { mentorId: mentorProfile.id }] },
    data: { answer: req.body.answer, answeredAt: new Date(), mentorId: mentorProfile.id },
  });
  if (claimed.count === 0) throw new ConflictError('This question has already been answered');
  const updated = await prisma.question.findUnique({ where: { id: req.params.id } });

  await prisma.notification.create({
    data: { userId: question.userId, title: 'Your question was answered', body: `"${question.title}" has a new answer.` },
  });

  res.status(200).json({ success: true, data: { question: updated } });
});

// -------------------- Mentorship Sessions --------------------

// REQUESTED -> SCHEDULED | CANCELLED, SCHEDULED -> COMPLETED | CANCELLED. COMPLETED and CANCELLED are final.
const SESSION_TRANSITIONS = {
  REQUESTED: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const SESSION_NOTICES = {
  SCHEDULED: (who, when) => ({ title: 'Session confirmed', body: `${who} confirmed the session on ${when}.` }),
  COMPLETED: (who, when) => ({ title: 'Session completed', body: `${who} marked the session on ${when} as completed.` }),
  CANCELLED: (who, when) => ({ title: 'Session cancelled', body: `${who} cancelled the session on ${when}.` }),
};

/**
 * POST /api/v1/sessions — a signed-in user requests a session with an approved mentor
 */
const requestSession = asyncHandler(async (req, res) => {
  const mentor = await prisma.mentorProfile.findUnique({ where: { id: req.body.mentorId } });
  if (!mentor || mentor.status !== 'APPROVED') throw new BadRequestError('Selected mentor is not available');
  if (mentor.userId === req.user.id) throw new BadRequestError('You cannot book a session with yourself');

  const session = await prisma.mentorshipSession.create({
    data: { userId: req.user.id, ...req.body },
  });

  await prisma.notification.create({
    data: {
      userId: mentor.userId,
      title: 'New session request',
      body: `${req.user.name} requested a session on ${session.scheduledAt.toUTCString()}.`,
    },
  });

  res.status(201).json({ success: true, data: { session } });
});

/**
 * PATCH /api/v1/sessions/:id — the mentor confirms, completes or cancels; the learner may only cancel.
 * Someone who is neither the learner nor the mentor of the session gets a 404.
 */
const updateSession = asyncHandler(async (req, res) => {
  const session = await prisma.mentorshipSession.findUnique({
    where: { id: req.params.id },
    include: { mentor: { select: { userId: true } } },
  });
  if (!session) throw new NotFoundError('Session not found');

  const isMentor = session.mentor.userId === req.user.id;
  const isRequester = session.userId === req.user.id;
  if (!isMentor && !isRequester) throw new NotFoundError('Session not found');

  const { status } = req.body;
  if (!isMentor && status !== 'CANCELLED') throw new ForbiddenError('You can only cancel a session you requested');
  if (!SESSION_TRANSITIONS[session.status].includes(status)) {
    throw new ConflictError(`A ${session.status.toLowerCase()} session cannot be changed to ${status.toLowerCase()}`);
  }
  const started = session.scheduledAt <= new Date();
  if (status === 'COMPLETED' && !started) throw new BadRequestError('A session can only be completed once it has started');
  if (status === 'SCHEDULED' && started) throw new BadRequestError('This session time has already passed; cancel it instead');

  // Guard against two people changing the same session at once.
  const { count } = await prisma.mentorshipSession.updateMany({
    where: { id: session.id, status: session.status },
    data: { status },
  });
  if (count === 0) throw new ConflictError('This session was just updated by someone else. Please refresh');

  const counterpartId = isMentor ? session.userId : session.mentor.userId;
  const notice = SESSION_NOTICES[status](req.user.name, session.scheduledAt.toUTCString());
  await prisma.notification.create({ data: { userId: counterpartId, ...notice } });

  const updated = await prisma.mentorshipSession.findUnique({ where: { id: session.id } });
  res.status(200).json({ success: true, data: { session: updated } });
});

/**
 * GET /api/v1/sessions/mine — sessions the signed-in user requested
 */
const listMySessions = asyncHandler(async (req, res) => {
  const sessions = await prisma.mentorshipSession.findMany({
    where: { userId: req.user.id },
    include: { mentor: { include: { user: { select: { name: true } } } } },
    orderBy: { scheduledAt: 'desc' },
  });
  res.status(200).json({ success: true, data: { sessions } });
});

module.exports = {
  applyAsMentor,
  getMyApplication,
  listMentors,
  getMentor,
  listApplications,
  listPendingApplications,
  reviewMentorApplication,
  getMyMenteeEngagement,
  askQuestion,
  listMyQuestions,
  answerQuestion,
  requestSession,
  updateSession,
  listMySessions,
};
