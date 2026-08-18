-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "bundle_id" TEXT;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_bundle_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "subscription_bundles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
