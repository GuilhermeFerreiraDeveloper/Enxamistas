ALTER TABLE "Profile"
  ADD COLUMN "birthTime" VARCHAR(5),
  ADD COLUMN "birthPlace" VARCHAR(120),
  ADD COLUMN "birthLatitude" DOUBLE PRECISION,
  ADD COLUMN "birthLongitude" DOUBLE PRECISION,
  ADD COLUMN "birthTimezone" VARCHAR(64),
  ADD COLUMN "astrologyChart" JSONB,
  ADD COLUMN "showAstrologyPublic" BOOLEAN NOT NULL DEFAULT false;
