// scripts/grant-watcher-role.ts — grant WATCHER_ROLE to the watcher wallet
// WITHOUT redeploying. Run after Brown creates + funds the watcher wallet
// and sends its public address.
//
// Run:
//   CONTRACT_ADDRESS=0x... WATCHER_ADDRESS=0x... \
//     DEPLOYER_PRIVATE_KEY=0x... npx hardhat run scripts/grant-watcher-role.ts --network base
// The deployer key stays in Brown's shell only — never committed, never sent.
import { ethers } from "hardhat";

async function main() {
  const contractAddress = process.env.CONTRACT_ADDRESS;
  const watcher = process.env.WATCHER_ADDRESS;
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error("CONTRACT_ADDRESS is not set (or not a valid address).");
  }
  if (!watcher || !ethers.isAddress(watcher)) {
    throw new Error(
      "WATCHER_ADDRESS is not set (or not a valid address). " +
        "Check the watcher wallet address and try again."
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
  const watcherRole = await nft.WATCHER_ROLE();
  console.log("Contract:", contractAddress);
  console.log("Granting WATCHER_ROLE to watcher wallet:", watcher);
  const tx = await nft.grantRole(watcherRole, watcher);
  await tx.wait();
  console.log("WATCHER_ROLE granted. Tx hash:", tx.hash);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
