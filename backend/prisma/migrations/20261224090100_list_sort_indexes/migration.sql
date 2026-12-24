-- The admin lists (audit log, feedback, reports) are shown newest first with a page at a time. On a table that
-- only grows, sorting every row for each page gets slower with time; these indexes let the database read the
-- first rows in order instead. (Measured on 400,000 audit rows: 24 ms -> 0.02 ms for the first page.)

-- CreateIndex
CREATE INDEX "feedback_createdAt_id_idx" ON "feedback"("createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "reports_status_createdAt_id_idx" ON "reports"("status", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_id_idx" ON "audit_logs"("createdAt" DESC, "id");
