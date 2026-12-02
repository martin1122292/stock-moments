import { expect } from "chai";
import { ethers } from "hardhat";
import type { MomentNFT } from "../typechain-types";

describe("MomentNFT", function () {
  async function deploy() {
    const [admin, watcher, alice, bob] = await ethers.getSigners();
    // MockUSDC stands in for the real USDC token (the contract takes the
    // USDC address as a constructor arg so tests can point it at the mock;
    // production deploy passes the verified real address — see deploy.ts).
    const MockUSDCFactory = await ethers.getContractFactory("MockUSDC");
    const usdc: any = await MockUSDCFactory.deploy();
    await usdc.waitForDeployment();
    const usdcAddress = await usdc.getAddress();

    const MomentNFTFactory = await ethers.getContractFactory("MomentNFT");
    // getContractFactory returns the generic factory here, so cast the
    // deployed contract to the generated MomentNFT type (tests pass at
    // runtime either way; this keeps `tsc --noEmit` green).
    const nft = (await MomentNFTFactory.deploy(usdcAddress)) as unknown as MomentNFT;
    await nft.waitForDeployment();

    const WATCHER_ROLE = await nft.WATCHER_ROLE();
    await nft.grantRole(WATCHER_ROLE, watcher.address);
    const TREASURY = await nft.TREASURY();
    // Fund alice with 10 USDC (6 decimals) for premium-mint tests.
    await usdc.mint(alice.address, 10_000_000n);
    return { nft, usdc, admin, watcher, alice, bob, WATCHER_ROLE, TREASURY };
  }

  function momentArgs(overrides: Record<string, unknown> = {}) {
    return {
      symbol: "NVDA",
      dateLabel: "2026-11-26",
      price: 14739000000n, // $147.39 with 8 decimals
      priceDecimals: 8,
      pctMoveBps: 250n, // +2.50%
      chainlinkRoundId: 123456n,
      closesAt: Math.floor(Date.now() / 1000) + 3600,
      cap: 100n,
      premium: false,
      premiumPriceUsdc: 0n,
      ...overrides,
    };
  }

  async function openMoment(nft: any, watcher: any, overrides: Record<string, unknown> = {}) {
    const a = momentArgs(overrides);
    await nft
      .connect(watcher)
      .createMoment(
        a.symbol,
        a.dateLabel,
        a.price,
        a.priceDecimals,
        a.pctMoveBps,
        a.chainlinkRoundId,
        a.closesAt,
        a.cap,
        a.premium,
        a.premiumPriceUsdc
      );
    return a;
  }

  it("watcher can open a moment; anyone else cannot", async function () {
    const { nft, watcher, alice } = await deploy();
    const a = momentArgs();
    await expect(
      nft
        .connect(watcher)
        .createMoment(
          a.symbol,
          a.dateLabel,
          a.price,
          a.priceDecimals,
          a.pctMoveBps,
          a.chainlinkRoundId,
          a.closesAt,
          a.cap,
          a.premium,
          a.premiumPriceUsdc
        )
    )
      .to.emit(nft, "MomentOpened")
      .withArgs(
        0,
        "NVDA",
        "2026-11-26",
        a.price,
        a.pctMoveBps,
        a.chainlinkRoundId,
        a.closesAt,
        a.cap
      );

    expect(await nft.nextMomentId()).to.equal(1);
    const m = await nft.moments(0);
    expect(m.symbol).to.equal("NVDA");
    expect(m.dateLabel).to.equal("2026-11-26");
    expect(m.exists).to.equal(true);

    await expect(
      nft
        .connect(alice)
        .createMoment(
          a.symbol,
          a.dateLabel,
          a.price,
          a.priceDecimals,
          a.pctMoveBps,
          a.chainlinkRoundId,
          a.closesAt,
          a.cap,
          a.premium,
          a.premiumPriceUsdc
        )
    ).to.be.reverted;
  });

  it("rejects a bad dateLabel (must be YYYY-MM-DD)", async function () {
    const { nft, watcher } = await deploy();
    const a = momentArgs({ dateLabel: "20261126" }); // 8 chars, not YYYY-MM-DD
    await expect(
      nft
        .connect(watcher)
        .createMoment(
          a.symbol,
          a.dateLabel,
          a.price,
          a.priceDecimals,
          a.pctMoveBps,
          a.chainlinkRoundId,
          a.closesAt,
          a.cap,
          a.premium,
          a.premiumPriceUsdc
        )
    ).to.be.revertedWith("MomentNFT: dateLabel must be YYYY-MM-DD");
  });

  it("mints within the window up to the cap, then reverts", async function () {
    const { nft, watcher, alice } = await deploy();
    await openMoment(nft, watcher, { cap: 3n });

    await nft.connect(alice).mint(0, 2);
    expect(await nft.balanceOf(alice.address, 0)).to.equal(2);
    // totalSupply is overloaded in ERC1155Supply (per-id + global) —
    // ethers v6 needs the explicit signature.
    expect(await nft["totalSupply(uint256)"](0)).to.equal(2);

    await expect(nft.connect(alice).mint(0, 2)).to.be.revertedWith(
      "MomentNFT: cap exceeded"
    );
    await nft.connect(alice).mint(0, 1);
    expect(await nft["totalSupply(uint256)"](0)).to.equal(3);
  });

  it("mint reverts after the window closes", async function () {
    const { nft, watcher, alice } = await deploy();
    await openMoment(nft, watcher);
    await nft.connect(watcher).closeMoment(0);
    expect(await nft.isWindowOpen(0)).to.equal(false);
    await expect(nft.connect(alice).mint(0, 1)).to.be.revertedWith(
      "MomentNFT: mint window is closed"
    );
  });

  it("premium moments cannot be minted for free (x402 lands Day 4)", async function () {
    const { nft, watcher, alice } = await deploy();
    await openMoment(nft, watcher, { premium: true, premiumPriceUsdc: 500000n });
    await expect(nft.connect(alice).mint(0, 1)).to.be.revertedWith(
      "MomentNFT: premium mint not enabled yet (x402, Day 4)"
    );
  });

  it("uri returns onchain JSON metadata with an SVG card image", async function () {
    const { nft, watcher } = await deploy();
    await openMoment(nft, watcher);

    const uri: string = await nft.uri(0);
    expect(uri.startsWith("data:application/json;base64,")).to.equal(true);
    const json = JSON.parse(
      Buffer.from(uri.replace("data:application/json;base64,", ""), "base64").toString("utf8")
    );
    expect(json.name).to.equal("Stock Moments - NVDA +2.50% - 2026-11-26");
    expect(json.description).to.contain("$147.39");
    expect(json.description).to.contain("Chainlink round 123456");
    expect(json.description).to.contain("NOT shares");
    expect(json.image.startsWith("data:image/svg+xml;base64,")).to.equal(true);
    const svg = Buffer.from(
      json.image.replace("data:image/svg+xml;base64,", ""),
      "base64"
    ).toString("utf8");
    expect(svg).to.contain("<svg");
    expect(svg).to.contain("NVDA");
    expect(svg).to.contain("+2.50%");
    expect(svg).to.contain("$147.39");
    expect(svg).to.contain("2026-11-26");
    expect(svg).to.contain("123456");
    expect(svg).to.contain("#22C55E"); // up move = green accent

    const byTrait = new Map(json.attributes.map((a: any) => [a.trait_type, a.value]));
    expect(byTrait.get("Symbol")).to.equal("NVDA");
    expect(byTrait.get("Date")).to.equal("2026-11-26");
    expect(byTrait.get("Price (USD)")).to.equal("147.39");
    expect(byTrait.get("Move")).to.equal("+2.50%");
    expect(byTrait.get("Move (bps)")).to.equal(250);
    expect(byTrait.get("Chainlink Round")).to.equal(123456);
    expect(byTrait.get("Supply Cap")).to.equal(100);
    expect(byTrait.get("Premium")).to.equal(false);
  });

  it("down-move card uses the red accent and a minus sign", async function () {
    const { nft, watcher } = await deploy();
    await openMoment(nft, watcher, { pctMoveBps: -325n, price: 14321000000n });
    const uri: string = await nft.uri(0);
    const json = JSON.parse(
      Buffer.from(uri.replace("data:application/json;base64,", ""), "base64").toString("utf8")
    );
    expect(json.name).to.contain("-3.25%");
    const svg = Buffer.from(
      json.image.replace("data:image/svg+xml;base64,", ""),
      "base64"
    ).toString("utf8");
    expect(svg).to.contain("-3.25%");
    expect(svg).to.contain("$143.21");
    expect(svg).to.contain("#EF4444"); // down move = red accent
  });

  it("uri reverts for a moment that does not exist", async function () {
    const { nft } = await deploy();
    await expect(nft.uri(0)).to.be.revertedWith("MomentNFT: moment does not exist");
  });
});

// --- mintPremium (x402 paid mint, Day-4 fix) ---
// The EIP-3009 authorization the x402 client builds: the wallet signs
// TransferWithAuthorization(from, to, value, validAfter, validBefore,
// nonce) under the USDC EIP-712 domain (name "USD Coin", version "2").
// The contract settles it atomically with the mint in one transaction.
describe("MomentNFT.mintPremium", function () {
  const EIP3009_TYPES = {
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  };

  async function deployPremium() {
    const [admin, watcher, alice, bob] = await ethers.getSigners();
    const MockUSDCFactory = await ethers.getContractFactory("MockUSDC");
    const usdc: any = await MockUSDCFactory.deploy();
    await usdc.waitForDeployment();
    const usdcAddress = await usdc.getAddress();

    const MomentNFTFactory = await ethers.getContractFactory("MomentNFT");
    const nft = (await MomentNFTFactory.deploy(usdcAddress)) as unknown as MomentNFT;
    await nft.waitForDeployment();
    await nft.grantRole(await nft.WATCHER_ROLE(), watcher.address);
    const TREASURY = await nft.TREASURY();
    await usdc.mint(alice.address, 10_000_000n); // 10 USDC for alice
    return { nft, usdc, usdcAddress, admin, watcher, alice, bob, TREASURY };
  }

  function momentArgs(overrides: Record<string, unknown> = {}) {
    return {
      symbol: "NVDA",
      dateLabel: "2026-11-27",
      price: 15153000000n, // $151.53 with 8 decimals
      priceDecimals: 8,
      pctMoveBps: 520n, // +5.20% — rare moment
      chainlinkRoundId: 999999n,
      closesAt: Math.floor(Date.now() / 1000) + 3600,
      cap: 100n,
      premium: true,
      premiumPriceUsdc: 500000n, // $0.50
      ...overrides,
    };
  }

  async function openMoment(nft: any, watcher: any, overrides: Record<string, unknown> = {}) {
    const a = momentArgs(overrides);
    await nft
      .connect(watcher)
      .createMoment(
        a.symbol,
        a.dateLabel,
        a.price,
        a.priceDecimals,
        a.pctMoveBps,
        a.chainlinkRoundId,
        a.closesAt,
        a.cap,
        a.premium,
        a.premiumPriceUsdc
      );
    return a;
  }

  // Sign an EIP-3009 authorization exactly as the x402 client does, and
  // split the 65-byte signature into (v, r, s) for mintPremium.
  async function signAuth(
    signer: any,
    usdcAddress: string,
    auth: {
      from: string;
      to: string;
      value: bigint;
      validAfter: bigint;
      validBefore: bigint;
      nonce: string;
    }
  ) {
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const domain = {
      name: "USD Coin",
      version: "2",
      chainId,
      verifyingContract: usdcAddress,
    };
    const sig = await signer.signTypedData(domain, EIP3009_TYPES, auth);
    const split = ethers.Signature.from(sig);
    return { v: split.v, r: split.r, s: split.s };
  }

  function nowSeconds() {
    return BigInt(Math.floor(Date.now() / 1000));
  }

  function freshNonce() {
    return ethers.hexlify(ethers.randomBytes(32));
  }

  it("premium mint succeeds with a valid authorization (USDC + NFT move atomically)", async function () {
    const { nft, usdc, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const auth = {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce,
    };
    const { v, r, s } = await signAuth(alice, usdcAddress, auth);

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    )
      .to.emit(nft, "MomentMinted")
      .withArgs(0, alice.address, 1);

    expect(await nft.balanceOf(alice.address, 0)).to.equal(1);
    expect(await nft["totalSupply(uint256)"](0)).to.equal(1);
    // USDC moved: alice -0.50, treasury +0.50.
    expect(await usdc.balanceOf(alice.address)).to.equal(10_000_000n - 500000n);
    expect(await usdc.balanceOf(TREASURY)).to.equal(500000n);
    // The nonce is spent on the token contract (replay protection).
    expect(await usdc.authorizationState(alice.address, nonce)).to.equal(true);
  });

  it("mintPremium charges price * amount for multi-mints", async function () {
    const { nft, usdc, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 1500000n, // 3 x $0.50
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await nft.connect(alice).mintPremium(0, 3, 0, validBefore, nonce, v, r, s);
    expect(await nft.balanceOf(alice.address, 0)).to.equal(3);
    expect(await usdc.balanceOf(alice.address)).to.equal(10_000_000n - 1500000n);
    expect(await usdc.balanceOf(TREASURY)).to.equal(1500000n);
  });

  it("mintPremium reverts for a non-premium moment", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher, { premium: false, premiumPriceUsdc: 0n });

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 0n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("MomentNFT: moment is not premium");
  });

  it("mintPremium reverts when the signed value does not match the price", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    // Signed for 499999, but the contract charges 500000 — USDC's
    // signature check fails, so the whole tx reverts (no underpayment).
    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 499999n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("FiatToken: invalid signature");
    expect(await nft.balanceOf(alice.address, 0)).to.equal(0);
  });

  it("mintPremium reverts with an expired authorization", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    const nonce = freshNonce();
    const validBefore = nowSeconds() - 10n; // already expired
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("MomentNFT: authorization expired");
  });

  it("mintPremium reverts with a not-yet-valid authorization", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 7200n;
    const validAfter = nowSeconds() + 3600n; // not valid for another hour
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, validAfter, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("FiatToken: authorization is not yet valid");
  });

  it("mintPremium reverts when the nonce is reused (replay)", async function () {
    const { nft, usdc, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const auth = {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce,
    };
    const { v, r, s } = await signAuth(alice, usdcAddress, auth);

    // First mint succeeds and spends the nonce.
    await nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s);
    expect(await usdc.balanceOf(alice.address)).to.equal(10_000_000n - 500000n);

    // Same authorization again: the token refuses the spent nonce, so
    // no second NFT and no second payment.
    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("FiatToken: authorization is used or canceled");
    expect(await nft.balanceOf(alice.address, 0)).to.equal(1);
    expect(await usdc.balanceOf(alice.address)).to.equal(10_000_000n - 500000n);
  });

  it("mintPremium reverts with insufficient USDC balance", async function () {
    const { nft, usdcAddress, watcher, bob, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);

    // bob holds no USDC at all.
    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(bob, usdcAddress, {
      from: bob.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(bob).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("ERC20: transfer amount exceeds balance");
    expect(await nft.balanceOf(bob.address, 0)).to.equal(0);
  });

  it("mintPremium reverts after the window closes", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher);
    await nft.connect(watcher).closeMoment(0);

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("MomentNFT: mint window is closed");
  });

  it("mintPremium reverts above the cap", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    await openMoment(nft, watcher, { cap: 1n });

    const validBefore = nowSeconds() + 3600n;
    const nonce1 = freshNonce();
    const first = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce: nonce1,
    });
    await nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce1, first.v, first.r, first.s);

    // Cap is now full (1/1); a second mint with a fresh nonce fails.
    const nonce2 = freshNonce();
    const second = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 500000n,
      validAfter: 0n,
      validBefore,
      nonce: nonce2,
    });
    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce2, second.v, second.r, second.s)
    ).to.be.revertedWith("MomentNFT: cap exceeded");
  });

  it("mintPremium reverts when the premium price is zero", async function () {
    const { nft, usdcAddress, watcher, alice, TREASURY } = await deployPremium();
    // A premium moment misconfigured with price 0 must not mint for free.
    await openMoment(nft, watcher, { premiumPriceUsdc: 0n });

    const nonce = freshNonce();
    const validBefore = nowSeconds() + 3600n;
    const { v, r, s } = await signAuth(alice, usdcAddress, {
      from: alice.address,
      to: TREASURY,
      value: 0n,
      validAfter: 0n,
      validBefore,
      nonce,
    });

    await expect(
      nft.connect(alice).mintPremium(0, 1, 0, validBefore, nonce, v, r, s)
    ).to.be.revertedWith("MomentNFT: premium price must be > 0");
  });

  it("free mint() still reverts for premium moments (paid path cannot be bypassed)", async function () {
    const { nft, watcher, alice } = await deployPremium();
    await openMoment(nft, watcher);
    await expect(nft.connect(alice).mint(0, 1)).to.be.revertedWith(
      "MomentNFT: premium mint not enabled yet (x402, Day 4)"
    );
  });
});
