-- CreateTable
CREATE TABLE "app_pairing_codes" (
    "id" SERIAL NOT NULL,
    "staffId" INTEGER NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_pairing_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_clients" (
    "id" VARCHAR(64) NOT NULL,
    "name" VARCHAR(191) NOT NULL,
    "redirectUris" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_codes" (
    "id" SERIAL NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "clientId" VARCHAR(64) NOT NULL,
    "staffId" INTEGER NOT NULL,
    "redirectUri" VARCHAR(1000) NOT NULL,
    "codeChallenge" VARCHAR(128) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_tokens" (
    "id" SERIAL NOT NULL,
    "clientId" VARCHAR(64) NOT NULL,
    "staffId" INTEGER NOT NULL,
    "accessHash" CHAR(64) NOT NULL,
    "accessExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshHash" CHAR(64) NOT NULL,
    "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_pairing_codes_codeHash_key" ON "app_pairing_codes"("codeHash");

-- CreateIndex
CREATE INDEX "app_pairing_codes_staffId_idx" ON "app_pairing_codes"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_codes_codeHash_key" ON "oauth_codes"("codeHash");

-- CreateIndex
CREATE INDEX "oauth_codes_clientId_idx" ON "oauth_codes"("clientId");

-- CreateIndex
CREATE INDEX "oauth_codes_staffId_idx" ON "oauth_codes"("staffId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_tokens_accessHash_key" ON "oauth_tokens"("accessHash");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_tokens_refreshHash_key" ON "oauth_tokens"("refreshHash");

-- CreateIndex
CREATE INDEX "oauth_tokens_clientId_idx" ON "oauth_tokens"("clientId");

-- CreateIndex
CREATE INDEX "oauth_tokens_staffId_idx" ON "oauth_tokens"("staffId");

-- AddForeignKey
ALTER TABLE "app_pairing_codes" ADD CONSTRAINT "app_pairing_codes_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
