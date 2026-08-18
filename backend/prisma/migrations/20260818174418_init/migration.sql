-- CreateEnum
CREATE TYPE "SubscriptionType" AS ENUM ('Free', 'Basic', 'Pro', 'Enterprise');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 3,
    "subscription_type" "SubscriptionType" NOT NULL DEFAULT 'Free',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
