ALTER TABLE "subscriptions" ADD COLUMN "stripeSubscriptionId" TEXT;
CREATE UNIQUE INDEX "subscriptions_stripeSubscriptionId_key" ON "subscriptions"("stripeSubscriptionId");
