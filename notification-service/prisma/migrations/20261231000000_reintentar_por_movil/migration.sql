-- DropIndex
DROP INDEX "push_deliveries_notification_id_device_hash_key";

-- AlterTable
ALTER TABLE "push_deliveries" ADD COLUMN     "attempt" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "push_deliveries_notification_id_device_hash_attempt_key" ON "push_deliveries"("notification_id", "device_hash", "attempt");
