// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title MockUSDC — TEST ONLY, never deployed to mainnet.
/// @notice Minimal stand-in for Circle's native USDC (FiatTokenV2) that
/// faithfully implements the parts MomentNFT relies on:
/// - EIP-712 domain name "USD Coin", version "2" (same as real USDC;
///   the x402 client signs authorizations against this domain).
/// - `transferWithAuthorization` (v, r, s) with real signature recovery,
///   strict validAfter / validBefore window checks, one-time nonce use
///   (`authorizationState`), and a balance check.
/// The (v, r, s) split and the `TransferWithAuthorization` typehash match
/// the EIP-3009 spec and the x402 evm client package 2.32.0.
contract MockUSDC is EIP712 {
    using ECDSA for bytes32;

    bytes32 public constant TRANSFER_WITH_AUTHORIZATION_TYPEHASH =
        keccak256(
            "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(bytes32 => bool)) public authorizationState;

    constructor() EIP712("USD Coin", "2") {}

    /// @notice Test helper: give an account USDC.
    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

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
    ) external {
        require(!authorizationState[from][nonce], "FiatToken: authorization is used or canceled");
        require(block.timestamp > validAfter, "FiatToken: authorization is not yet valid");
        require(block.timestamp < validBefore, "FiatToken: authorization is expired");

        bytes32 structHash = keccak256(
            abi.encode(
                TRANSFER_WITH_AUTHORIZATION_TYPEHASH,
                from,
                to,
                value,
                validAfter,
                validBefore,
                nonce
            )
        );
        address signer = _hashTypedDataV4(structHash).recover(v, r, s);
        require(signer == from, "FiatToken: invalid signature");

        authorizationState[from][nonce] = true;
        require(balanceOf[from] >= value, "ERC20: transfer amount exceeds balance");
        balanceOf[from] -= value;
        balanceOf[to] += value;
    }
}
