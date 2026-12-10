-- AlterTable
ALTER TABLE `AccountingEntry` MODIFY `description` TEXT NULL;

-- AlterTable
ALTER TABLE `AgreementSignature` MODIFY `signatureImageUrl` LONGTEXT NULL;

-- AlterTable
ALTER TABLE `AgreementTemplateVersion` MODIFY `content` LONGTEXT NOT NULL;

-- AlterTable
ALTER TABLE `ApplicationApproval` MODIFY `notes` TEXT NULL;

-- AlterTable
ALTER TABLE `Auction` MODIFY `description` TEXT NULL;

-- AlterTable
ALTER TABLE `Disbursement` MODIFY `notes` TEXT NULL;

-- AlterTable
ALTER TABLE `FeeSnapshot` ADD COLUMN `applicationId` VARCHAR(191) NULL,
    ADD COLUMN `rate` DECIMAL(10, 6) NULL,
    MODIFY `calculationNotes` TEXT NULL;

-- AlterTable
ALTER TABLE `ItemHandover` MODIFY `notes` TEXT NULL;

-- AlterTable
ALTER TABLE `ItemInspection` MODIFY `description` TEXT NULL;

-- AlterTable
ALTER TABLE `ItemRelease` MODIFY `notes` TEXT NULL;

-- AlterTable
ALTER TABLE `Notification` MODIFY `message` TEXT NOT NULL;

-- AlterTable
ALTER TABLE `PawnApplication` ADD COLUMN `completedAt` DATETIME(3) NULL,
    MODIFY `rejectionReason` TEXT NULL,
    MODIFY `notes` TEXT NULL;

-- AlterTable
ALTER TABLE `PawnItem` MODIFY `conditionDescription` TEXT NULL;

-- AlterTable
ALTER TABLE `Payment` MODIFY `rejectionReason` TEXT NULL;

-- AlterTable
ALTER TABLE `UserSession` ADD COLUMN `revokedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `Valuation` MODIFY `conditionNotes` TEXT NULL,
    MODIFY `valuationNotes` TEXT NULL;

-- CreateTable
CREATE TABLE `IdempotencyKey` (
    `id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'PENDING',
    `responseBody` LONGTEXT NOT NULL,
    `responseStatus` INTEGER NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `IdempotencyKey_key_key`(`key`),
    INDEX `IdempotencyKey_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConcurrencyLock` (
    `id` VARCHAR(191) NOT NULL,
    `resourceKey` VARCHAR(191) NOT NULL,
    `lockedAt` DATETIME(3) NOT NULL,
    `lockedBy` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ConcurrencyLock_resourceKey_key`(`resourceKey`),
    INDEX `ConcurrencyLock_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `AuctionPayment_referenceNumber_key` ON `AuctionPayment`(`referenceNumber`);

-- CreateIndex
CREATE INDEX `FeeSnapshot_applicationId_idx` ON `FeeSnapshot`(`applicationId`);

-- CreateIndex
CREATE UNIQUE INDEX `Payment_referenceNumber_key` ON `Payment`(`referenceNumber`);

-- AddForeignKey
ALTER TABLE `FeeSnapshot` ADD CONSTRAINT `FeeSnapshot_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `PawnApplication`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

