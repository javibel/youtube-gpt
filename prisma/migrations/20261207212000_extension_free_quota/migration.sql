CREATE TABLE "extension_video_quota_days" (
  "userId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  CONSTRAINT "extension_video_quota_days_pkey" PRIMARY KEY ("userId", "day"),
  CONSTRAINT "extension_video_quota_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "extension_video_snapshots" (
  "userId" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  "result" JSONB NOT NULL,
  CONSTRAINT "extension_video_snapshots_pkey" PRIMARY KEY ("userId", "videoId"),
  CONSTRAINT "extension_video_snapshots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
