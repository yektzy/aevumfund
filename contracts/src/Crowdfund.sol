// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice EIP-3009 (USDC-style) signed transfers. tUSD8 on Aevum implements this.
interface IERC3009 {
    function receiveWithAuthorization(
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

/// @title Crowdfund — AevumFund
/// @notice Crowdfunding in tUSD8 on QDay Aevum testnet. Anyone creates a campaign with
///         a goal and a deadline; backers contribute (standard approve + contribute, or
///         gasless via an off-chain EIP-3009 signature the relayer submits). If the goal
///         is reached by the deadline, the creator claims the full raised amount. If not,
///         every backer can refund exactly what they contributed.
/// @dev Same patterns as InvoicePay: EIP-3009 `receiveWithAuthorization`, nonce =
///      `authorizationNonce(id)` = keccak256(abi.encode(address(this), id)), SafeERC20,
///      custom errors, events. Unlike InvoicePay's `pay`, contributions vary, so
///      `contributeWithAuthorization` takes an explicit `amount` argument — and the
///      contract validates it matches the signed value by passing it straight to
///      `receiveWithAuthorization` (the token reverts on mismatch). Funds are only
///      moved after the deadline: `claim` pays the creator only when funded, `refund`
///      pays a backer only when under goal, and both are reentrancy-guarded with
///      checks-effects-interactions.
contract Crowdfund is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Campaign {
        address creator;
        uint256 goal;
        uint256 raised;
        uint64 deadline;
        uint64 createdAt;
        bytes32 descriptionHash;
        bool claimed;
    }

    IERC20 public immutable token;

    mapping(bytes32 campaignId => Campaign) private _campaigns;
    /// campaignId => backer => amount contributed (0 until the backer contributes).
    mapping(bytes32 campaignId => mapping(address backer => uint256)) private _contributions;
    /// campaignId => backer => true once the backer has been refunded.
    mapping(bytes32 campaignId => mapping(address backer => bool)) private _refunded;

    event CampaignCreated(
        bytes32 indexed campaignId, address indexed creator, uint256 goal, uint64 deadline, bytes32 descriptionHash
    );
    event Contributed(bytes32 indexed campaignId, address indexed backer, uint256 amount, uint256 raised);
    event Claimed(bytes32 indexed campaignId, address indexed creator, uint256 amount);
    event Refunded(bytes32 indexed campaignId, address indexed backer, uint256 amount);

    error ZeroAmount();
    error ZeroAddress();
    error CampaignExists(bytes32 campaignId);
    error CampaignNotFound(bytes32 campaignId);
    error CampaignExpired(bytes32 campaignId);
    error CampaignNotExpired(bytes32 campaignId);
    error NotCreator(bytes32 campaignId);
    error NotFunded(bytes32 campaignId);
    error AlreadyFunded(bytes32 campaignId);
    error AlreadyClaimed(bytes32 campaignId);
    error AlreadyRefunded(bytes32 campaignId);
    error NothingToRefund(bytes32 campaignId);

    constructor(IERC20 token_) {
        if (address(token_) == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// @notice Create a campaign. `campaignId` must be unguessable (the app uses random
    ///         32 bytes) so nobody can front-run a real creator's id.
    function createCampaign(bytes32 campaignId, uint256 goal, uint64 deadline, bytes32 descriptionHash)
        external
    {
        if (goal == 0) revert ZeroAmount();
        if (deadline <= block.timestamp) revert CampaignExpired(campaignId);
        if (_campaigns[campaignId].creator != address(0)) revert CampaignExists(campaignId);
        _campaigns[campaignId] = Campaign({
            creator: msg.sender,
            goal: goal,
            raised: 0,
            deadline: deadline,
            createdAt: uint64(block.timestamp),
            descriptionHash: descriptionHash,
            claimed: false
        });
        emit CampaignCreated(campaignId, msg.sender, goal, deadline, descriptionHash);
    }

    /// @notice Contribute `amount` tUSD8 to `campaignId`. Pulls the tokens from the
    ///         caller into this contract; they stay here until `claim` or `refund`.
    function contribute(bytes32 campaignId, uint256 amount) external nonReentrant {
        Campaign storage c = _campaign(campaignId);
        if (amount == 0) revert ZeroAmount();
        if (block.timestamp > c.deadline) revert CampaignExpired(campaignId);
        _record(campaignId, msg.sender, amount);
        token.safeTransferFrom(msg.sender, address(this), amount);
    }

    /// @notice Gasless contribution: the backer signs an EIP-3009 `ReceiveWithAuthorization`
    ///         off-chain and anyone (the app's relayer, the creator, an AI agent) submits
    ///         it. The backer needs no native gas.
    /// @dev The signed nonce must be `authorizationNonce(campaignId)`. That ties the
    ///      signature to this campaign, so a relayer can't reuse it to fund a different
    ///      campaign. `to` in the signed message must be this contract, and the signed
    ///      `value` must equal `amount` — the token enforces both and reverts otherwise.
    function contributeWithAuthorization(
        bytes32 campaignId,
        address from,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        Campaign storage c = _campaign(campaignId);
        if (amount == 0) revert ZeroAmount();
        if (block.timestamp > c.deadline) revert CampaignExpired(campaignId);
        _record(campaignId, from, amount);
        bytes32 nonce = authorizationNonce(campaignId);
        IERC3009(address(token)).receiveWithAuthorization(
            from, address(this), amount, validAfter, validBefore, nonce, v, r, s
        );
    }

    /// @notice Creator claims the full raised amount, after the deadline, only when the
    ///         goal was reached. One claim only; no partial claims.
    function claim(bytes32 campaignId) external nonReentrant {
        Campaign storage c = _campaign(campaignId);
        if (msg.sender != c.creator) revert NotCreator(campaignId);
        if (block.timestamp <= c.deadline) revert CampaignNotExpired(campaignId);
        if (c.raised < c.goal) revert NotFunded(campaignId);
        if (c.claimed) revert AlreadyClaimed(campaignId);
        c.claimed = true;
        uint256 amount = c.raised;
        emit Claimed(campaignId, c.creator, amount);
        token.safeTransfer(c.creator, amount);
    }

    /// @notice Backer refunds exactly what they contributed, after the deadline, only
    ///         when the goal was missed. One refund per backer.
    function refund(bytes32 campaignId) external nonReentrant {
        Campaign storage c = _campaign(campaignId);
        if (block.timestamp <= c.deadline) revert CampaignNotExpired(campaignId);
        if (c.raised >= c.goal) revert AlreadyFunded(campaignId);
        uint256 amount = _contributions[campaignId][msg.sender];
        if (amount == 0) revert NothingToRefund(campaignId);
        if (_refunded[campaignId][msg.sender]) revert AlreadyRefunded(campaignId);
        _refunded[campaignId][msg.sender] = true;
        emit Refunded(campaignId, msg.sender, amount);
        token.safeTransfer(msg.sender, amount);
    }

    /// @notice The EIP-3009 nonce a backer must sign to contribute to `campaignId`
    ///         through this contract.
    function authorizationNonce(bytes32 campaignId) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), campaignId));
    }

    function campaignOf(bytes32 campaignId) external view returns (Campaign memory) {
        return _campaign(campaignId);
    }

    function contributionOf(bytes32 campaignId, address backer) external view returns (uint256) {
        return _contributions[campaignId][backer];
    }

    function isFunded(bytes32 campaignId) external view returns (bool) {
        Campaign memory c = _campaigns[campaignId];
        return c.creator != address(0) && c.raised >= c.goal;
    }

    function isExpired(bytes32 campaignId) external view returns (bool) {
        Campaign memory c = _campaigns[campaignId];
        return c.creator != address(0) && block.timestamp > c.deadline;
    }

    function _campaign(bytes32 campaignId) private view returns (Campaign storage c) {
        c = _campaigns[campaignId];
        if (c.creator == address(0)) revert CampaignNotFound(campaignId);
    }

    function _record(bytes32 campaignId, address backer, uint256 amount) private {
        Campaign storage c = _campaigns[campaignId];
        c.raised += amount;
        _contributions[campaignId][backer] += amount;
        emit Contributed(campaignId, backer, amount, c.raised);
    }
}
