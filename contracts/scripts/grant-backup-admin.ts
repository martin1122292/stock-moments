// scripts/grant-backup-admin.ts — grant DEFAULT_ADMIN_ROLE to Brown's
// second wallet WITHOUT redeploying. Use this when the deploy-time grant
// was skipped or failed (e.g. a mistyped BACKUP_ADMIN_ADDRESS).
//
// Run:
//   CONTRACT_ADDRESS=0x... BACKUP_ADMIN_ADDRESS=0x... \
//     DEPLOYER_PRIVATE_KEY=0x... npx hardhat run scripts/grant-backup-admin.ts --network base
// The deployer key stays in Brown's shell only — never committed, never sent.
import { ethers } from "hardhat";

async function main() {
  const contractAddress = process.env.CONTRACT_ADDRESS;
  const backupAdmin = process.env.BACKUP_ADMIN_ADDRESS;
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error("CONTRACT_ADDRESS is not set (or not a valid address).");
  }
  if (!backupAdmin || !ethers.isAddress(backupAdmin)) {
    throw new Error(
      "BACKUP_ADMIN_ADDRESS is not set (or not a valid address). " +
        "Check the second wallet address and try again."
    );
  }
  if (!key || !key.startsWith("0x") || key.length !== 66) {
    throw new Error(
      "DEPLOYER_PRIVATE_KEY is not set (or not a 0x-prefixed 32-byte hex key). " +
        "Set it in the environment before running. Never commit a private key."
    );
  }

  const MomentNFT = await ethers.getContractFactory("MomentNFT");
  const nft = MomentNFT.attach(contractAddress);
  const adminRole = await nft.DEFAULT_ADMIN_ROLE();
  console.log("Contract:", contractAddress);
  console.log("Granting DEFAULT_ADMIN_ROLE to backup admin:", backupAdmin);
  const tx = await nft.grantRole(adminRole, backupAdmin);
  await tx.wait();
  console.log("Backup admin granted. Tx hash:", tx.hash);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
