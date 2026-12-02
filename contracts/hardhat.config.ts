import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const config: HardhatUserConfig = {
  // OpenZeppelin 5.6 uses the Cancun `mcopy` opcode; Hardhat's default
  // Paris EVM cannot compile it. Base mainnet supports Cancun (Ecotone).
  solidity: {
    version: "0.8.28",
    settings: {
      evmVersion: "cancun",
      // Day 2: the onchain metadata/SVG builders hit "stack too deep"
      // without IR. viaIR + optimizer is the compiler's own suggested fix
      // and also cuts deploy gas; uri() is view-only, so no mint-gas impact.
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
    },
  },
  networks: {
    // Base mainnet (chain 8453). RPC only.
    // Deployment (Day 3): the deployer key comes ONLY from the
    // DEPLOYER_PRIVATE_KEY env var — never hardcoded, never committed.
    // If the var is unset, the base network has no signers and any deploy
    // attempt fails cleanly (scripts/deploy.ts also checks the var first).
    base: {
      url: "https://mainnet.base.org",
      chainId: 8453,
      accounts: process.env.DEPLOYER_PRIVATE_KEY
        ? [process.env.DEPLOYER_PRIVATE_KEY]
        : [],
    },
  },
};

export default config;
