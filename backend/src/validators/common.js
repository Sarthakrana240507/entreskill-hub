/**
 * Largest page number a list endpoint accepts. With a page size of at most 100 this keeps the database
 * offset far inside a 32-bit integer; a larger value used to make Prisma fail with a server error.
 */
const MAX_PAGE = 1_000_000;

/** Largest number of items accepted in any list a client sends (skills, interests, roadmap steps...). */
const MAX_ITEMS = 200;

module.exports = { MAX_PAGE, MAX_ITEMS };
