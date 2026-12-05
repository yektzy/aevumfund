# AevumFund — Crowdfunding in tUSD8 on QDay Aevum

**Aevum Builder Challenge #1 — QDay (DoraHacks). Track: Crowdfunding.**

Anyone creates a funding campaign in tUSD8 — a goal, a deadline, a description — and shares the link. Backers contribute through the link, standard (approve + contribute) or gasless (one EIP-3009 signature, the app's relayer submits it). If the goal is reached by the deadline, the creator claims the full raised amount. If not, every backer refunds exactly what they contributed. The contract enforces both outcomes; there is no admin, no manual payout, no database.

> Built on the [Aevum Starter Kit](https://github.com/qday-io/aevum-starter-kit) (MIT, PQA Labs). See [Credits](#credits).

## Status

| Item | State |
|---|---|
| Contracts (`Crowdfund.sol`) | Built, 52 unit tests + 7 fork tests green (real tUSD8) |
| Web app (Next.js) | Campaign list / create / detail + contribute (standard + gasless) + claim / refund + activity + gasless relayer |
| Aevum testnet deploy | ✅ Deployed 5 Dec 2026 (see [Deployed on Aevum testnet](#deployed-on-aevum-testnet-chain-44005)) |
| Testnet E2E (claim + refund paths) | ✅ Verified 5 Dec 2026 (see [CROWDFUND-DEPLOY.md](CROWDFUND-DEPLOY.md)) |
| Live gasless relay test | ✅ Verified 5 Dec 2026 (see [Live gasless relay test](#live-gasless-relay-test)) |
| Live demo URL + video | ⏳ Phase 2 |
| DoraHacks submission | ⏳ Before 11 Dec 2026, 15:00 WIB |

## How it works

```mermaid
flowchart LR
    C[Creator] -->|createCampaign\ngoal, deadline| F[Crowdfund\non Aevum]
    C -->|shares link| B[Backer]
    B -->|Standard:\napprove + contribute| F
    B -->|Gasless:\nsigns EIP-3009| R[Relayer]
    R -->|contributeWithAuthorization| F
    F -->|deadline passes| X{raised >= goal?}
    X -->|yes| K[Creator claims\nfull raised amount]
    X -->|no| U[Each backer refunds\nexactly what they gave]
    F -->|CampaignCreated /\nContributed / Claimed / Refunded| A[Activity page]
```

1. **Creator starts a campaign** — goal in tUSD8, deadline, description. The app generates an unguessable 32-byte campaign id and calls `Crowdfund.createCampaign`. The campaign (creator, goal, raised, deadline, description hash) lives on-chain. The title and description are kept in the browser's localStorage for display; only their hash is on-chain.
2. **Creator shares the link** — `/campaign/<campaignId>`. The id is random, so the link can't be guessed.
3. **Backers contribute**, two ways:
   - **Standard**: approve the exact amount, then `contribute(campaignId, amount)`.
   - **Gasless**: sign one EIP-3009 `ReceiveWithAuthorization` (free, off-chain); the app's relayer submits `contributeWithAuthorization` and pays the gas. The backer needs no tQDAY.
4. **After the deadline**, exactly one outcome, enforced by the contract:
   - Goal reached: the creator — only the creator — calls `claim` and receives the full raised amount, once.
   - Goal missed: every backer calls `refund` and gets back exactly what they contributed, once each.

### Safety properties

- **Unguessable campaign ids** — random 32 bytes; sequential ids could be claimed in advance.
- **Deadline enforced** — contributing, claiming, or refunding at the wrong time reverts (`CampaignExpired` / `CampaignNotExpired`).
- **Claim or refund, never both** — one comparison (raised vs goal) decides the outcome; a funded campaign can't be refunded, an unfunded one can't be claimed.
- **No partial claims, exact refunds** — `claim` pays the full raised amount once; `refund` pays the backer's exact contribution once. Both are reentrancy-guarded with checks-effects-interactions.
- **Signature bound to the campaign** — the EIP-3009 nonce is `keccak256(Crowdfund, campaignId)`, so a signature cannot be replayed onto another campaign, and `receiveWithAuthorization` (not `transferWithAuthorization`) means only Crowdfund can pull the funds. The signed value must equal the submitted amount — the token enforces it.
- **One gasless contribution per backer per campaign** — the nonce is per campaign, so the token marks it used after the first gasless contribution. Further contributions from the same backer use Standard mode.
- **Relayer rails (kept from the starter kit)** — only `contributeWithAuthorization` on our own Crowdfund, only amounts > 0, only campaigns that exist and haven't ended, only unused EIP-3009 nonces, skips in-flight campaign+backer pairs, simulates before sending, refuses anvil's public keys on a real network, 1-hour signature window, per-IP / per-payer rate limits, daily cap.

## Contracts

| Contract | Purpose |
|---|---|
| `contracts/src/Crowdfund.sol` | AevumFund: campaigns + contributions (standard + gasless) + claim / refund |
| `contracts/src/InvoicePay.sol` | AevumPay (separate build, same repo history): invoices + exact-amount payments |
| `contracts/src/Checkout.sol` | Starter kit demo checkout (kept for reference; the app doesn't use it) |
| `contracts/src/mocks/MockUSD8.sol` | Local tUSD8 stand-in for `make anvil` only |

Network: QDay Aevum testnet, chain `44005`, RPC `https://rpc-test.qday.info` (HTTPS only, no WebSocket), EVM **Shanghai** (`evm_version = "shanghai"` — never Cancun), legacy (type 0) transactions, tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals, EIP-2612 + EIP-3009, EIP-712 domain `tUSD8` v2). `eth_getLogs` is limited to 1,000 blocks — the app reads events with `getLogsChunked`. Contract verification on the explorer is not working yet, so addresses + the exact commit are listed here instead of a verification link.

## Deployed on Aevum testnet (chain 44005)

Deployed 5 Dec 2026 from a test-only deployer wallet funded by the QDay Discord faucet (1 tQDAY + 5 tUSD8). Full record: [CROWDFUND-DEPLOY.md](CROWDFUND-DEPLOY.md).

| Item | Address / hash |
|---|---|
| Crowdfund | [`0x41671638E555a0E78bA7aA6541e3593eDC4D5Dca`](https://explorer-test.qday.info/address/0x41671638E555a0E78bA7aA6541e3593eDC4D5Dca) |
| Crowdfund deploy tx | [`0x625724a3462dd9d0d3f863c8b9f103caff38ac3fa90a34f95f0552ec88a31322`](https://explorer-test.qday.info/tx/0x625724a3462dd9d0d3f863c8b9f103caff38ac3fa90a34f95f0552ec88a31322) |
| Deploy block | `4936047` |
| tUSD8 (6 decimals) | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |

Testnet E2E proofs (5 Dec 2026, deployer = creator + backer for both campaigns):

| Test | Result |
|---|---|
| Campaign A, goal 0.50 tUSD8 — two standard contributions of 0.25, then `claim` | ✅ claim tx `0xadb1a2fe4729c6673298e3b03cf0f319fe0ed84e312dd84fc41197b0b4f31cbc`, creator +0.50 tUSD8 exactly |
| Campaign B, goal 5.00 tUSD8 — one contribution of 0.25, then `refund` | ✅ refund tx `0x71f84563c7d9b0e540e2ffc7803fc11e3c709c0cb43d39791b0dfb6500200c30`, backer +0.25 tUSD8 exactly |

Note: explorer contract verification is not working yet (per QDay docs), so addresses and the exact commit are listed here instead of verification links.

## Live gasless relay test

Verified 5 Dec 2026 against the production build running locally (`node .next/standalone/server.js`, testnet env, relayer = deployer test wallet). The deployer created a fresh campaign and contributed gaslessly through the running relayer — the only on-chain spend was the create + relay gas:

| Item | Value |
|---|---|
| Campaign id | `0xb5cc6983457dfc672725661439bd08d012a8b380aa79c21cc9493276cd2d94c0` |
| Goal / deadline | 0.50 tUSD8 / ~1h from creation |
| createCampaign tx | [`0x65307ced211a446a3839440f53fd327da43e8ce5cbaf72d67512cb3c43c25e53`](https://explorer-test.qday.info/tx/0x65307ced211a446a3839440f53fd327da43e8ce5cbaf72d67512cb3c43c25e53) (block 4937778) |
| Gasless contribution | 0.25 tUSD8, EIP-3009 signed by the deployer, submitted by the relayer |
| Relay tx | [`0xd206520f2dfa0792bd7a20a6a8aa90898ccbacd2da837ca17a23c9cc9ac0c472`](https://explorer-test.qday.info/tx/0xd206520f2dfa0792bd7a20a6a8aa90898ccbacd2da837ca17a23c9cc9ac0c472) (block 4937783, status 1) |
| On-chain verification | `campaignOf` raised = 250000, exactly 1 `Contributed` event (amount 250000, raised 250000) |

Deployer balances: tQDAY 0.696083 → 0.695751, tUSD8 3.25 → 3.00 (the 0.25 is held by Crowdfund for this campaign; the goal wasn't reached, so it is refundable by the deployer after the deadline).

## Quickstart (local fork, no funds needed)

```bash
git clone --recursive <this-repo>
cd aevumfund
make install          # Solidity libs + JS packages
make check            # build, Shanghai opcode check, unit tests, fork tests, typecheck
```

Run the whole app against a local copy of Aevum, with the real tUSD8:

```bash
# terminal 1: local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make fork

# terminal 2: deploy + test money
make deploy-crowdfund-fork            # prints the Crowdfund address
make deal TO=<your wallet address>    # 100 tUSD8 + 10 tQDAY, on the fork only

cp web/.env.example web/.env.local
#   NEXT_PUBLIC_NETWORKS=fork
#   NEXT_PUBLIC_CROWDFUND_FORK=<address from deploy-crowdfund-fork>
#   NEXT_PUBLIC_DEPLOY_BLOCK_FORK=<deploy block>
#   RELAYER_PRIVATE_KEY=<a test key>   (optional: enables gasless mode)
make dev                              # http://localhost:3000
```

Use the **Local fork / Aevum testnet** switcher in the app's header. The fork has its own chain ID (440050) so signatures made there can't be replayed on the real testnet.

Deploying to Aevum testnet:

```bash
cast wallet import aevum-deployer --interactive   # paste the key of a TEST wallet
cast wallet address --account aevum-deployer      # fund it from the Discord faucet
make deploy-crowdfund-aevum ACCOUNT=aevum-deployer
```

Then set `NEXT_PUBLIC_CROWDFUND_AEVUM` in `web/.env.local` and add `aevum` to `NEXT_PUBLIC_NETWORKS`. Get test tokens: QDay Discord (`/faucet`, 1 tQDAY + 5 tUSD8, no mainnet balance needed) or the [web faucet](https://faucet.qday.info) (requires ~0.0001 ETH or 1 USDT/USDC on Ethereum mainnet — see its FAQ).

## Project layout

```
contracts/            Foundry project (evm_version shanghai, solc 0.8.24)
  src/Crowdfund.sol   AevumFund: campaigns + contributions + claim / refund
  src/InvoicePay.sol  AevumPay (separate build): invoices + exact-amount payments
  src/Checkout.sol    starter kit demo checkout (kept for reference)
  test/               unit tests (MockUSD8) + test/fork (real tUSD8 on a fork)
  script/DeployCrowdfund.s.sol  deploys ONLY Crowdfund
  script/Deploy.s.sol           deploys Checkout + InvoicePay (AevumPay)
packages/aevum/       chain config, ABIs (crowdfundAbi, checkoutAbi, invoicePayAbi), EIP-3009 helpers, getLogsChunked
web/                  Next.js app (wagmi + RainbowKit)
  src/app/            campaign list (/) + create (/campaigns/new) + detail (/campaign/[id])
  src/app/activity/   Contributed / Claimed / Refunded events, read in 1,000-block chunks
  src/app/docs/       docs, incl. "Add Aevum to your wallet"
  src/app/api/relay/  gasless relayer (server-side, rails intact)
examples/             runnable TypeScript scripts (agent demo, setup check, read payments) — AevumPay-era, kept for reference
```

## Tests

```bash
make build            # compile + Shanghai opcode check
make test             # unit tests, no network — 52 tests (25 Crowdfund + 11 Checkout + 16 InvoicePay)
make test-fork        # against the real tUSD8 on a local fork — 7 tests (2 Crowdfund + 5 pre-existing)
make check            # everything above + typecheck
```

## How to reproduce (testnet)

1. Get test tokens from the QDay Discord faucet (`/faucet`, 1 tQDAY + 5 tUSD8).
2. Open the demo, connect a wallet, add Aevum testnet when asked (see Docs › Add Aevum to your wallet).
3. Start a campaign (goal 0.50 tUSD8, deadline 1 hour out), share the link, contribute 0.25 tUSD8 — once gasless (sign only), once standard (approve + contribute).
4. Wait for the deadline, then claim as the creator (funded) or refund as a backer (unfunded). Every step shows its transaction hash on the campaign and activity pages.

## Credits

- Based on the [Aevum Starter Kit](https://github.com/qday-io/aevum-starter-kit) (MIT, © 2026 PQA Labs). The kit's `Checkout.sol`, relayer rails, `getLogsChunked`, and EIP-3009 helpers are reused; `Crowdfund.sol`, the crowdfunding UI, and the relay adaptation are new work for this challenge.
- Third-party licenses are listed in [NOTICE.md](NOTICE.md). This repo is MIT licensed — see [LICENSE](LICENSE).

## Submitting

Judges: contract addresses + the exact commit are listed above (see [Deployed on Aevum testnet](#deployed-on-aevum-testnet-chain-44005)). The campaign and Activity pages show transaction hashes for every contribution, claim, and refund. Demo video: TBD (phase 2).
