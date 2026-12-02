// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/token/ERC1155/extensions/ERC1155Supply.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Base64.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

/// @notice Minimal EIP-3009 interface: only the (v, r, s) overload of
/// `transferWithAuthorization` that MomentNFT needs. USDC (FiatTokenV2)
/// implements this; the (v, r, s) form matches the signature the x402
/// Exact-scheme client builds and splits (see the x402 evm package 2.32.0
/// `eip3009ABI` in the installed package). The token contract itself
/// verifies the EIP-712 signature against its own domain
/// (name "USD Coin", version "2", chainId, verifyingContract = USDC).
interface IERC3009 {
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

/// @title Stock Moments — MomentNFT
/// @notice One ERC-1155 token id per "moment": a sharp move in a tokenized
/// stock (B20) price, read from a Chainlink feed. When the off-chain watcher
/// detects a move past the threshold it opens a limited mint window for that
/// moment; each moment has a supply cap. Metadata stored onchain carries the
/// date, price, % move and Chainlink round id as evidence.
///
/// @dev Metadata is generated fully ONCHAIN (Day 2): `uri(id)` returns a
/// data-URI JSON whose `image` is a deterministic SVG card rendered from
/// the moment data — no external server, no IPFS dependency for the MVP.
/// Free mint only (gas). Rare (±5%) moments are PREMIUM: they mint only
/// through `mintPremium`, which settles a $0.50 USDC payment per copy via
/// EIP-3009 `transferWithAuthorization` (the x402 Exact-scheme flow, Day 4)
/// atomically with the mint — payment fails => the whole tx reverts, so a
/// user can never pay without receiving the NFT. `mint()` still reverts
/// for premium moments, so the paid path cannot be bypassed.
/// @dev v2 (27/11/2026, Option A): adds `mintPremium` + USDC interface.
/// The previously deployed contract #2 (0x3D8D...) has no paid mint and
/// cannot be upgraded; this version replaces it (same parameters otherwise).
contract MomentNFT is ERC1155, ERC1155Supply, AccessControl {
    using Strings for uint256;

    bytes32 public constant WATCHER_ROLE = keccak256("WATCHER_ROLE");

    /// @notice Native USDC on Base (Circle). VERIFIED 27/11/2026 on
    /// Basescan (live token page, FiatTokenProxy, 12.79M holders) and
    /// against the x402 evm package 2.32.0 default-asset list for eip155:8453.
    /// NOTE: earlier workspace notes carried a typo'd address ending
    /// ...bd029029 — that address is NOT USDC. Always use this one.
    /// @dev Immutable, set once in the constructor. It is a constructor
    /// argument (not a source-code constant) for exactly one reason:
    /// testability — a hardcoded address cannot be tested against a mock
    /// USDC, because the mock lives at a different address and a call to
    /// an empty address succeeds vacuously. The deploy script hardcodes
    /// this verified address (not an env var), so nothing can be mistyped
    /// at deploy time; after deploy it can never change.
    address public immutable USDC;

    /// @notice Premium-mint revenue goes here: Brown's deployer wallet.
    /// Immutable — no admin can redirect it after deploy.
    address public constant TREASURY = 0x91b3869f46278e4710d41AfD811c093ae76D7Ac9;

    struct Moment {
        string symbol; // e.g. "NVDA" (1-10 chars, set by the watcher)
        string dateLabel; // e.g. "2026-11-26" (YYYY-MM-DD, set by the watcher)
        int256 price; // Chainlink answer (raw, in feed decimals)
        uint8 priceDecimals; // feed decimals (8 for the NVDA feed)
        int256 pctMoveBps; // signed move vs reference price, basis points
        uint80 chainlinkRoundId;
        uint256 openedAt;
        uint256 closesAt;
        uint256 cap; // max supply for this moment id
        bool premium; // true = rare moment, paid mint via x402 (Day 4)
        uint256 premiumPriceUsdc; // USDC amount (6 decimals) if premium
        bool exists;
    }

    uint256 public nextMomentId;
    mapping(uint256 => Moment) public moments;

    event MomentOpened(
        uint256 indexed momentId,
        string symbol,
        string dateLabel,
        int256 price,
        int256 pctMoveBps,
        uint80 chainlinkRoundId,
        uint256 closesAt,
        uint256 cap
    );
    event MomentClosed(uint256 indexed momentId);
    event MomentMinted(uint256 indexed momentId, address indexed to, uint256 amount);

    constructor(address usdc_) ERC1155("") {
        require(usdc_ != address(0), "MomentNFT: USDC address is zero");
        USDC = usdc_;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Open a new moment. Only the watcher role (off-chain service).
    /// @param dateLabel YYYY-MM-DD in the watcher timezone (Asia/Ho_Chi_Minh).
    function createMoment(
        string calldata symbol,
        string calldata dateLabel,
        int256 price,
        uint8 priceDecimals,
        int256 pctMoveBps,
        uint80 chainlinkRoundId,
        uint256 closesAt,
        uint256 cap,
        bool premium,
        uint256 premiumPriceUsdc
    ) external onlyRole(WATCHER_ROLE) returns (uint256 momentId) {
        require(closesAt > block.timestamp, "MomentNFT: closesAt must be in future");
        require(cap > 0, "MomentNFT: cap must be > 0");
        require(bytes(symbol).length >= 1 && bytes(symbol).length <= 10, "MomentNFT: bad symbol");
        require(bytes(dateLabel).length == 10, "MomentNFT: dateLabel must be YYYY-MM-DD");

        momentId = nextMomentId++;
        moments[momentId] = Moment({
            symbol: symbol,
            dateLabel: dateLabel,
            price: price,
            priceDecimals: priceDecimals,
            pctMoveBps: pctMoveBps,
            chainlinkRoundId: chainlinkRoundId,
            openedAt: block.timestamp,
            closesAt: closesAt,
            cap: cap,
            premium: premium,
            premiumPriceUsdc: premiumPriceUsdc,
            exists: true
        });

        emit MomentOpened(
            momentId,
            symbol,
            dateLabel,
            price,
            pctMoveBps,
            chainlinkRoundId,
            closesAt,
            cap
        );
    }

    /// @notice Close a moment early. Only the watcher role.
    function closeMoment(uint256 momentId) external onlyRole(WATCHER_ROLE) {
        require(moments[momentId].exists, "MomentNFT: moment does not exist");
        moments[momentId].closesAt = block.timestamp;
        emit MomentClosed(momentId);
    }

    /// @notice True while the mint window is open for a moment.
    function isWindowOpen(uint256 momentId) public view returns (bool) {
        Moment storage m = moments[momentId];
        return
            m.exists &&
            block.timestamp >= m.openedAt &&
            block.timestamp < m.closesAt;
    }

    /// @notice Mint `amount` copies of a moment. Free (gas only).
    /// Premium moments revert here — they mint only via `mintPremium`,
    /// which settles the USDC payment first, so the paid path cannot be
    /// bypassed.
    function mint(uint256 momentId, uint256 amount) external {
        Moment storage m = moments[momentId];
        require(m.exists, "MomentNFT: moment does not exist");
        require(isWindowOpen(momentId), "MomentNFT: mint window is closed");
        require(amount > 0, "MomentNFT: amount must be > 0");
        require(!m.premium, "MomentNFT: premium mint not enabled yet (x402, Day 4)");
        require(totalSupply(momentId) + amount <= m.cap, "MomentNFT: cap exceeded");

        _mint(msg.sender, momentId, amount, "");
        emit MomentMinted(momentId, msg.sender, amount);
    }

    /// @notice Mint `amount` copies of a PREMIUM (rare, ±5%) moment, paying
    /// `premiumPriceUsdc` USDC per copy to TREASURY via EIP-3009.
    /// This is the x402 Exact-scheme flow: the frontend's x402 client asks
    /// the wallet to sign a `TransferWithAuthorization` (EIP-712 domain:
    /// name "USD Coin", version "2", chainId 8453, verifyingContract USDC)
    /// for `from` = the minter, `to` = TREASURY, `value` = price * amount;
    /// this function settles that authorization onchain, atomically with
    /// the mint, in a single transaction.
    /// @param validAfter / validBefore / nonce / v / r / s The EIP-3009
    /// authorization the minter signed (x402 default validity: 1h).
    /// @dev Payment happens BEFORE the mint, and both are in the same tx:
    /// if the USDC call reverts (bad signature, wrong value, expired,
    /// reused nonce, insufficient balance) the whole tx reverts — the user
    /// can never pay without receiving the NFT, and can never mint without
    /// paying. The exact amount is computed onchain from the moment's
    /// stored price, never taken from the caller, so underpayment is
    /// impossible: a signature over any other value fails USDC's check.
    /// Reentrancy: USDC's transferWithAuthorization makes no calls back
    /// into the sender or recipient (FiatTokenV2 internal transfer, no
    /// hooks) and TREASURY is an EOA, so there is no reentrancy vector;
    /// the only state change after the external call is _mint + the event.
    function mintPremium(
        uint256 momentId,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        Moment storage m = moments[momentId];
        require(m.exists, "MomentNFT: moment does not exist");
        require(isWindowOpen(momentId), "MomentNFT: mint window is closed");
        require(amount > 0, "MomentNFT: amount must be > 0");
        require(m.premium, "MomentNFT: moment is not premium");
        require(m.premiumPriceUsdc > 0, "MomentNFT: premium price must be > 0");
        require(totalSupply(momentId) + amount <= m.cap, "MomentNFT: cap exceeded");
        require(validBefore > block.timestamp, "MomentNFT: authorization expired");

        // Checked arithmetic (Solidity 0.8): overflows revert.
        uint256 value = m.premiumPriceUsdc * amount;

        // Settle the signed authorization: USDC verifies the signature,
        // enforces validAfter / validBefore and one-time nonce use, then
        // moves `value` from msg.sender to TREASURY. Any failure reverts
        // this whole transaction (atomic with the mint below).
        IERC3009(USDC).transferWithAuthorization(
            msg.sender,
            TREASURY,
            value,
            validAfter,
            validBefore,
            nonce,
            v,
            r,
            s
        );

        _mint(msg.sender, momentId, amount, "");
        emit MomentMinted(momentId, msg.sender, amount);
    }

    // --- Onchain metadata (Day 2) ---

    /// @notice Per-token metadata as a data-URI JSON (ERC-1155 `uri`).
    /// The image is the onchain SVG moment card, base64-encoded.
    function uri(uint256 momentId) public view override returns (string memory) {
        Moment storage m = moments[momentId];
        require(m.exists, "MomentNFT: moment does not exist");
        return
            string(
                abi.encodePacked(
                    "data:application/json;base64,",
                    Base64.encode(bytes(_metadataJson(momentId)))
                )
            );
    }

    // Split into head + attributes to stay under the stack-depth limit
    // (one giant abi.encodePacked with ~30 parts does not compile).
    function _metadataJson(uint256 momentId) internal view returns (string memory) {
        return
            string(
                abi.encodePacked(
                    _metadataHead(momentId),
                    _attributesJson(momentId),
                    "]}"
                )
            );
    }

    function _metadataHead(uint256 momentId) internal view returns (string memory) {
        Moment storage m = moments[momentId];
        string memory priceStr = _formatPrice(m.price, m.priceDecimals);
        string memory pctStr = _formatPct(m.pctMoveBps);
        return
            string(
                abi.encodePacked(
                    '{"name":"Stock Moments - ',
                    m.symbol,
                    " ",
                    pctStr,
                    " - ",
                    m.dateLabel,
                    '","description":"A collectible moment from Stock Moments: ',
                    m.symbol,
                    " moved ",
                    pctStr,
                    " to $",
                    priceStr,
                    " on ",
                    m.dateLabel,
                    " (Chainlink round ",
                    uint256(m.chainlinkRoundId).toString(),
                    "). Moment NFTs and the Zora community coin are NOT shares and carry no shareholder rights.",
                    '","image":"data:image/svg+xml;base64,',
                    Base64.encode(bytes(_cardSvg(momentId))),
                    '","attributes":['
                )
            );
    }

    function _attributesJson(uint256 momentId) internal view returns (string memory) {
        Moment storage m = moments[momentId];
        return
            string(
                abi.encodePacked(
                    '{"trait_type":"Symbol","value":"',
                    m.symbol,
                    '"},{"trait_type":"Date","value":"',
                    m.dateLabel,
                    '"},{"trait_type":"Price (USD)","value":"',
                    _formatPrice(m.price, m.priceDecimals),
                    '"},{"trait_type":"Move","value":"',
                    _formatPct(m.pctMoveBps),
                    '"},{"trait_type":"Move (bps)","value":',
                    _intToString(m.pctMoveBps),
                    '},{"trait_type":"Chainlink Round","value":',
                    uint256(m.chainlinkRoundId).toString(),
                    '},{"trait_type":"Supply Cap","value":',
                    m.cap.toString(),
                    '},{"trait_type":"Premium","value":',
                    m.premium ? "true" : "false",
                    "}"
                )
            );
    }

    /// @notice The moment card: deterministic 600x600 SVG from the moment
    /// data. Dark background, green for up / red for down, big % move.
    /// Single quotes are used for SVG attributes to avoid escaping.
    function _cardSvg(uint256 momentId) internal view returns (string memory) {
        Moment storage m = moments[momentId];
        string memory pctStr = _formatPct(m.pctMoveBps);
        string memory priceStr = _formatPrice(m.price, m.priceDecimals);
        string memory accent = m.pctMoveBps > 0
            ? "#22C55E"
            : m.pctMoveBps < 0
                ? "#EF4444"
                : "#A1A1AA";
        return
            string(
                abi.encodePacked(
                    "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600' viewBox='0 0 600 600'>",
                    "<rect width='600' height='600' fill='#0B0B0F'/>",
                    "<rect x='24' y='24' width='552' height='552' fill='none' stroke='#26262E' stroke-width='2' rx='16'/>",
                    "<text x='48' y='72' font-family='monospace' font-size='20' fill='#8B8B96' letter-spacing='4'>STOCK MOMENTS</text>",
                    "<text x='48' y='200' font-family='monospace' font-size='88' font-weight='bold' fill='#FFFFFF'>",
                    m.symbol,
                    "</text>",
                    "<text x='48' y='300' font-family='monospace' font-size='96' font-weight='bold' fill='",
                    accent,
                    "'>",
                    pctStr,
                    "</text>",
                    "<text x='48' y='370' font-family='monospace' font-size='28' fill='#D4D4D8'>$",
                    priceStr,
                    " - ",
                    m.dateLabel,
                    "</text>",
                    "<text x='48' y='420' font-family='monospace' font-size='20' fill='#8B8B96'>Chainlink round ",
                    uint256(m.chainlinkRoundId).toString(),
                    "</text>",
                    "<text x='48' y='540' font-family='monospace' font-size='16' fill='#71717A'>NOT SHARES - NO SHAREHOLDER RIGHTS</text>",
                    "</svg>"
                )
            );
    }

    /// @notice Format a raw feed price as dollars with 2 decimals, e.g. 15153047041 @ 8 -> "151.53".
    function _formatPrice(int256 price, uint8 priceDecimals) internal pure returns (string memory) {
        require(price >= 0, "MomentNFT: price must be >= 0");
        uint256 scale = 10 ** uint256(priceDecimals);
        uint256 v = uint256(price);
        uint256 whole = v / scale;
        uint256 frac2 = ((v % scale) * 100) / scale;
        return
            string(
                abi.encodePacked(
                    whole.toString(),
                    ".",
                    frac2 < 10 ? "0" : "",
                    frac2.toString()
                )
            );
    }

    /// @notice Signed int256 -> decimal string (OZ Strings only covers uint256).
    function _intToString(int256 v) internal pure returns (string memory) {
        if (v >= 0) return uint256(v).toString();
        return string(abi.encodePacked("-", uint256(-v).toString()));
    }

    /// @notice Format a signed basis-point move, e.g. 250 -> "+2.50%", -325 -> "-3.25%".
    function _formatPct(int256 bps) internal pure returns (string memory) {
        string memory sign = bps >= 0 ? "+" : "-";
        uint256 a = bps >= 0 ? uint256(bps) : uint256(-bps);
        uint256 whole = a / 100;
        uint256 frac = a % 100;
        return
            string(
                abi.encodePacked(
                    sign,
                    whole.toString(),
                    ".",
                    frac < 10 ? "0" : "",
                    frac.toString(),
                    "%"
                )
            );
    }

    // --- OpenZeppelin overrides ---

    function _update(
        address from,
        address to,
        uint256[] memory ids,
        uint256[] memory values
    ) internal override(ERC1155, ERC1155Supply) {
        super._update(from, to, ids, values);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC1155, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
