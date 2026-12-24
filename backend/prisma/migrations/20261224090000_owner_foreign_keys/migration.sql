-- BusinessIdea.createdById and Resource.uploadedById were plain text columns with no constraint, so a row could
-- point at an account that no longer exists. Add real foreign keys that clear the pointer (ON DELETE SET NULL) when
-- an account is removed; the idea or resource itself stays.
--
-- Rows that already point at a missing account would make the constraint fail, so first clear only those dead
-- pointers. No row is deleted and no valid link is touched.
UPDATE "business_ideas" SET "createdById" = NULL
WHERE "createdById" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "users"."id" = "business_ideas"."createdById");

UPDATE "resources" SET "uploadedById" = NULL
WHERE "uploadedById" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "users"."id" = "resources"."uploadedById");

-- CreateIndex (the foreign key's lookups when an account is removed; resources_uploadedById_idx already exists)
CREATE INDEX "business_ideas_createdById_idx" ON "business_ideas"("createdById");

-- AddForeignKey
ALTER TABLE "business_ideas" ADD CONSTRAINT "business_ideas_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resources" ADD CONSTRAINT "resources_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
