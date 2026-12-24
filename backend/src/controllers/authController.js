const bcrypt = require('bcrypt');
const prisma = require('../config/prisma');
const asyncHandler = require('../utils/asyncHandler');
const { ConflictError, UnauthorizedError, NotFoundError, BadRequestError } = require('../utils/errors');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  getTokenExpiry,
} = require('../utils/token');

const SALT_ROUNDS = 12;

// Compared against when the email is unknown, so "no such user" costs the same
// time as "wrong password" and can't be used to enumerate accounts by timing.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('timing-equalizer-not-a-real-password', SALT_ROUNDS);

function sanitizeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

/**
 * Issues an access + refresh token pair. Only a SHA-256 hash of the refresh token
 * is persisted, and its expiry is taken from the signed token itself.
 */
async function issueTokenPair(user) {
  const accessToken = signAccessToken({ userId: user.id, role: user.role });
  const refreshToken = signRefreshToken({ userId: user.id });

  await prisma.refreshToken.create({
    data: { tokenHash: hashToken(refreshToken), userId: user.id, expiresAt: getTokenExpiry(refreshToken) },
  });

  // Housekeeping: drop this user's expired sessions so the table doesn't grow forever.
  await prisma.refreshToken.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });

  return { accessToken, refreshToken };
}

/**
 * POST /api/v1/auth/register
 * Always creates a USER. The MENTOR role is granted only when an admin approves
 * a mentor application (see mentorController.reviewMentorApplication).
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.user.create({
    data: { name, email, passwordHash, role: 'USER' },
  });

  const tokens = await issueTokenPair(user);

  res.status(201).json({
    success: true,
    data: { user: sanitizeUser(user), ...tokens },
  });
});

/**
 * POST /api/v1/auth/login
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await prisma.user.findUnique({ where: { email } });

  // Always run a bcrypt comparison (constant-ish time) and always report the same
  // error, so neither timing nor the message reveals whether the account exists.
  const validPassword = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_PASSWORD_HASH);
  if (!user || !validPassword) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Only someone who proved they know the password learns the account is deactivated.
  if (!user.isActive) {
    throw new UnauthorizedError('This account has been deactivated. Contact support.');
  }

  const tokens = await issueTokenPair(user);

  res.status(200).json({
    success: true,
    data: { user: sanitizeUser(user), ...tokens },
  });
});

/**
 * POST /api/v1/auth/refresh
 * Rotates refresh tokens: the presented token is revoked and a new pair issued.
 * Presenting an already-revoked token means it was replayed (possible theft), so
 * every session of that user is revoked and they must log in again.
 */
const refresh = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (err) {
    throw new UnauthorizedError('Invalid or expired refresh token');
  }

  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
  if (!stored) {
    throw new UnauthorizedError('Refresh token is no longer valid. Please log in again.');
  }

  if (stored.revoked) {
    await prisma.refreshToken.updateMany({ where: { userId: stored.userId, revoked: false }, data: { revoked: true } });
    throw new UnauthorizedError('Refresh token is no longer valid. Please log in again.');
  }

  if (stored.expiresAt < new Date()) {
    throw new UnauthorizedError('Refresh token is no longer valid. Please log in again.');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || !user.isActive) {
    throw new UnauthorizedError('Account no longer available');
  }

  // Rotate: revoke old (only if still unrevoked — guards against a concurrent replay), issue new pair
  const { count } = await prisma.refreshToken.updateMany({ where: { id: stored.id, revoked: false }, data: { revoked: true } });
  if (count === 0) throw new UnauthorizedError('Refresh token is no longer valid. Please log in again.');

  const tokens = await issueTokenPair(user);

  res.status(200).json({ success: true, data: tokens });
});

/**
 * POST /api/v1/auth/logout
 * Revokes the presented refresh token so it can no longer be used to mint new access tokens.
 */
const logout = asyncHandler(async (req, res) => {
  const { refreshToken } = req.body || {};
  if (refreshToken) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken) },
      data: { revoked: true },
    });
  }
  res.status(200).json({ success: true, data: { message: 'Logged out successfully' } });
});

/**
 * GET /api/v1/auth/me
 */
const getMe = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: { mentorProfile: true, skillProfile: true },
  });
  if (!user) throw new NotFoundError('User not found');
  res.status(200).json({ success: true, data: { user: sanitizeUser(user) } });
});

/**
 * PATCH /api/v1/auth/me — update basic account details (display name).
 */
const updateMe = asyncHandler(async (req, res) => {
  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { name: req.body.name },
    include: { mentorProfile: true, skillProfile: true },
  });
  res.status(200).json({ success: true, data: { user: sanitizeUser(user) } });
});

/**
 * PATCH /api/v1/auth/change-password
 */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) throw new NotFoundError('User not found');

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new BadRequestError('Current password is incorrect');

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

  // Revoke all existing refresh tokens to force re-login on other devices
  await prisma.refreshToken.updateMany({ where: { userId: user.id, revoked: false }, data: { revoked: true } });

  res.status(200).json({ success: true, data: { message: 'Password updated successfully. Please log in again.' } });
});

module.exports = { register, login, refresh, logout, getMe, updateMe, changePassword };
