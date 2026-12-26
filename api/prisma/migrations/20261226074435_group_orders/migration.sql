/*
  Warnings:

  - Added the required column `restaurantId` to the `GroupSession` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "GroupSession" ADD COLUMN     "restaurantId" TEXT NOT NULL,
ADD COLUMN     "split" JSONB;

-- AddForeignKey
ALTER TABLE "GroupSession" ADD CONSTRAINT "GroupSession_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
