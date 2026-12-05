import { parseAbi, type Address } from "viem";

/** tUSD8 on Aevum testnet: a USDC-style token (FiatTokenV2) with 6 decimals, EIP-2612 and EIP-3009. */
export const TUSD8_ADDRESS: Address = "0x456569838f1d43009A91ebA4263147Afd7233483";
export const TUSD8_DECIMALS = 6;

/** EIP-712 domain of tUSD8. MockUSD8 (local) uses the same name and version. */
export function tusd8Domain(chainId: number, verifyingContract: Address) {
  return { name: "tUSD8", version: "2", chainId, verifyingContract } as const;
}

export const erc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export const eip3009Abi = parseAbi([
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
]);

/** ABI of contracts/src/Checkout.sol. */
export const checkoutAbi = parseAbi([
  "function token() view returns (address)",
  "function merchant() view returns (address)",
  "function pay(bytes32 orderId, uint256 amount)",
  "function payWithAuthorization(bytes32 orderId, address from, uint256 amount, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationNonce(bytes32 orderId) view returns (bytes32)",
  "function isPaid(bytes32 orderId) view returns (bool)",
  "function paymentOf(bytes32 orderId) view returns ((address payer, uint64 paidAt, uint256 amount))",
  "event Paid(bytes32 indexed orderId, address indexed payer, uint256 amount)",
  "error AlreadyPaid(bytes32 orderId)",
  "error ZeroAmount()",
  "error ZeroAddress()",
]);

/**
 * ABI of contracts/src/InvoicePay.sol (AevumPay). Unlike Checkout, the price lives
 * on-chain in the invoice: `pay` takes NO amount argument and always pulls exactly
 * `invoice.amount`, so a dust payment can never mark an invoice as paid. Apps must
 * still check `isFullyPaid` (payment exists AND amount equals the invoice amount),
 * never `isPaid` alone.
 */
export const invoicePayAbi = parseAbi([
  "function token() view returns (address)",
  "function createInvoice(bytes32 invoiceId, uint256 amount, uint64 dueAt, bytes32 descriptionHash)",
  "function pay(bytes32 invoiceId)",
  "function payWithAuthorization(bytes32 invoiceId, address from, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationNonce(bytes32 invoiceId) view returns (bytes32)",
  "function invoiceOf(bytes32 invoiceId) view returns ((address merchant, uint256 amount, uint64 dueAt, uint64 createdAt, bytes32 descriptionHash))",
  "function paymentOf(bytes32 invoiceId) view returns ((address payer, uint64 paidAt, uint256 amount))",
  "function isPaid(bytes32 invoiceId) view returns (bool)",
  "function isFullyPaid(bytes32 invoiceId) view returns (bool)",
  "event InvoiceCreated(bytes32 indexed invoiceId, address indexed merchant, uint256 amount, uint64 dueAt, bytes32 descriptionHash)",
  "event Paid(bytes32 indexed invoiceId, address indexed payer, uint256 amount)",
  "error ZeroAmount()",
  "error ZeroAddress()",
  "error InvoiceExists(bytes32 invoiceId)",
  "error InvoiceNotFound(bytes32 invoiceId)",
  "error AlreadyPaid(bytes32 invoiceId)",
  "error InvoiceExpired(bytes32 invoiceId)",
]);

/**
 * ABI of contracts/src/Crowdfund.sol (AevumFund). Campaigns take a goal and a
 * deadline in tUSD8; backers contribute (standard or gasless EIP-3009). After
 * the deadline the creator claims the full raised amount only when the goal
 * was reached, otherwise each backer refunds exactly what they contributed.
 * `contributeWithAuthorization` takes an explicit `amount` (contributions
 * vary, unlike InvoicePay's fixed invoice amount); the token enforces that it
 * matches the signed value.
 */
export const crowdfundAbi = parseAbi([
  "function token() view returns (address)",
  "function createCampaign(bytes32 campaignId, uint256 goal, uint64 deadline, bytes32 descriptionHash)",
  "function contribute(bytes32 campaignId, uint256 amount)",
  "function contributeWithAuthorization(bytes32 campaignId, address from, uint256 amount, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function claim(bytes32 campaignId)",
  "function refund(bytes32 campaignId)",
  "function authorizationNonce(bytes32 campaignId) view returns (bytes32)",
  "function campaignOf(bytes32 campaignId) view returns ((address creator, uint256 goal, uint256 raised, uint64 deadline, uint64 createdAt, bytes32 descriptionHash, bool claimed))",
  "function contributionOf(bytes32 campaignId, address backer) view returns (uint256)",
  "function isFunded(bytes32 campaignId) view returns (bool)",
  "function isExpired(bytes32 campaignId) view returns (bool)",
  "event CampaignCreated(bytes32 indexed campaignId, address indexed creator, uint256 goal, uint64 deadline, bytes32 descriptionHash)",
  "event Contributed(bytes32 indexed campaignId, address indexed backer, uint256 amount, uint256 raised)",
  "event Claimed(bytes32 indexed campaignId, address indexed creator, uint256 amount)",
  "event Refunded(bytes32 indexed campaignId, address indexed backer, uint256 amount)",
  "error ZeroAmount()",
  "error ZeroAddress()",
  "error CampaignExists(bytes32 campaignId)",
  "error CampaignNotFound(bytes32 campaignId)",
  "error CampaignExpired(bytes32 campaignId)",
  "error CampaignNotExpired(bytes32 campaignId)",
  "error NotCreator(bytes32 campaignId)",
  "error NotFunded(bytes32 campaignId)",
  "error AlreadyFunded(bytes32 campaignId)",
  "error AlreadyClaimed(bytes32 campaignId)",
  "error AlreadyRefunded(bytes32 campaignId)",
  "error NothingToRefund(bytes32 campaignId)",
]);
