-- Store a SHA-256 hash of each refresh token instead of the raw JWT, so a database
-- leak cannot be replayed as live sessions. Existing rows are converted in place
-- (sha256 is built into PostgreSQL 11+), so current sessions keep working.

-- DropIndex
DROP INDEX "refresh_tokens_token_key";

-- AlterTable: rename, then hash the existing values
ALTER TABLE "refresh_tokens" RENAME COLUMN "token" TO "tokenHash";
UPDATE "refresh_tokens" SET "tokenHash" = encode(sha256(convert_to("tokenHash", 'UTF8')), 'hex');

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");
