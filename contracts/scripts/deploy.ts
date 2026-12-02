// scripts/deploy.ts — deploy MomentNFT to Base mainnet (Day 3).
//
// SAFETY:
// - The deployer key comes ONLY from the DEPLOYER_PRIVATE_KEY env var.
//   It is never hardcoded, never written to disk, and never committed.
// - Run:
//     DEPLOYER_PRIVATE_KEY=0x... npx hardhat run scripts/deploy.ts --network base
//   (or export the var first in the same shell; never put it in a .env
//   file inside this repo — watcher/.env.example documents the same rule).
// - The script deploys the contract and STOPS. It does NOT grant roles,
//   does NOT fund anything, does NOT touch the watcher wallet. Post-deploy
//   steps (grant WATCHER_ROLE, fund the watcher wallet) are separate,
//   approved steps — see build/DAY3-PREP-LOG.md.
// - Requires Brown's contract review first. Do not run before he approves.
// - Optional backup admin (Brown's decision 26/11): set BACKUP_ADMIN_ADDRESS
//   to a second wallet address of Brown's and the script grants it
//   DEFAULT_ADMIN_ROLE right after deploy (one extra tx, ~$0.01). The
//   backup admin has the same powers as the deployer (grant/revoke roles);
//   it exists only so role management survives losing the deployer key.
//   If the var is unset, no grant happens and the deployer stays sole admin.
import { ethers } from "hardhat";

// Native USDC on Base (Circle) — VERIFIED 27/11/2026 on Basescan (live
// token page, FiatTokenProxy) and against the @x402/evm 2.32.0 default
// asset list for eip155:8453. Hardcoded here (NOT an env var) so it
// cannot be mistyped at deploy time. NOTE: earlier workspace notes
// carried a typo'd address ending ...bd029029 — that is NOT USDC.
const USDC_ON_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

async function main() {
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key || !key.startsWith("0x") || key.length !== 66) {
    throw new Error(
      "DEPLOYER_PRIVATE_KEY is not set (or not a 0x-prefixed 32-byte hex key). " +
        "Set it in the environment before deploying. Never commit a private key."
    );
  }

  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  console.log("Network chainId:", network.chainId);
  console.log("Deployer:", deployer.address);
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Deployer balance (ETH):", ethers.formatEther(balance));

  // Validate the backup admin address BEFORE deploying, so a typo fails
  // fast instead of after the deploy tx (26/11: a bad BACKUP_ADMIN_ADDRESS
  // aborted the grant step after a successful deploy — the contract was
  // fine, only the grant didn't happen).
  const backupAdmin = process.env.BACKUP_ADMIN_ADDRESS;
  if (backupAdmin && !ethers.isAddress(backupAdmin)) {
    throw new Error("BACKUP_ADMIN_ADDRESS is set but is not a valid address.");
  }

  const MomentNFT = await ethers.getContractFactory("MomentNFT");
  const nft = await MomentNFT.deploy(USDC_ON_BASE);
  await nft.waitForDeployment();
  const address = await nft.getAddress();
  console.log("MomentNFT deployed at:", address);
  console.log("USDC (immutable):", await nft.USDC());
  console.log("TREASURY (immutable):", await nft.TREASURY());
  console.log("Deploy tx hash:", nft.deploymentTransaction()?.hash);

  if (backupAdmin) {
    console.log("Granting DEFAULT_ADMIN_ROLE to backup admin:", backupAdmin);
    const tx = await nft.grantRole(await nft.DEFAULT_ADMIN_ROLE(), backupAdmin);
    await tx.wait();
    console.log("Backup admin granted. Tx hash:", tx.hash);
  }
  console.log(
    "DONE. Next (separate approved steps): grant WATCHER_ROLE to the watcher wallet, " +
      "fund the watcher wallet, record the address in frontend .env.local."
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
