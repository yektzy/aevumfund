# AevumFund — Crowdfund Deploy + Testnet E2E ✅ (5 Des 2026)

Second build for Aevum QDay Builder Challenge #1, track **Crowdfunding**.
Contract: `contracts/src/Crowdfund.sol` (Solidity ^0.8.24, EVM Shanghai).

Chain: Aevum testnet (44005), RPC https://rpc-test.qday.info
Deployer (test-only wallet): 0xbc78c17f68e009047e0Bc9A565a557F2118d08Ae
Token: tUSD8 0x456569838f1d43009A91ebA4263147Afd7233483 (6 decimals)

## Contract

| Item | Value |
|---|---|
| Crowdfund | 0x41671638E555a0E78bA7aA6541e3593eDC4D5Dca |
| Deploy tx | 0x625724a3462dd9d0d3f863c8b9f103caff38ac3fa90a34f95f0552ec88a31322 |
| Deploy block | 4936047 (status 1, gas used 893,440) |
| Explorer | https://explorer-test.qday.info/address/0x41671638E555a0E78bA7aA6541e3593eDC4D5Dca |
| Broadcast log | contracts/broadcast/DeployCrowdfund.s.sol/44005/run-latest.json |

Deployed with `forge script contracts/script/DeployCrowdfund.s.sol --rpc-url
https://rpc-test.qday.info --broadcast --legacy --account aevum-deployer`
(`make deploy-crowdfund-aevum ACCOUNT=aevum-deployer`). Only Crowdfund was
deployed — Checkout / InvoicePay were NOT redeployed. `cast code` verified
non-empty on chain.

## Tests (`make check` — fully green)

- Build: clean (solc 0.8.24, Shanghai-safe per `tools/check-shanghai.mjs`).
- Unit tests: **52/52 passed** — 25 Crowdfund (`contracts/test/Crowdfund.t.sol`:
  create ok + reverts, contribute ok + reverts, gasless
  `contributeWithAuthorization` incl. wrong-amount revert, claim success +
  reverts, refund exact + reverts, views) + 11 Checkout + 16 InvoicePay.
- Fork tests (real tUSD8 on local fork): **7/7 passed** — 2 Crowdfund
  (`contracts/test/fork/CrowdfundFork.t.sol`: claim-success with one standard
  + one gasless backer, refund path with goal missed) + 5 pre-existing.
- `pnpm -r typecheck`: clean (includes the new `crowdfundAbi` in
  `packages/aevum/src/contracts.ts`).

## Testnet E2E (5 Des 2026, deployer = creator + backer for both campaigns)

### Campaign A — claim path (goal reached)

- Campaign ID: 0xf2d87eade7d72a071f8e3fc9af2232c0afa63f441dc3e2422e2d8fa4be179870
- Goal 0.50 tUSD8 (500000), deadline 1796469972 (~15 min), descriptionHash
  0x10636d7bc599ebba408c43948ccee8a15d014fe88e5cbe7828ca11a2471a5360
- createCampaign tx: 0xecad937bb68bb10876bc107526b4eee4a9a2bf3b4b5cff9ada09867b90990726 (block 4936076, `CampaignCreated` confirmed)
- approve 0.75 tUSD8 tx: 0x1aee9c97ded3f8cefd7bcf37580fb6836089b1dba60f6503bf8c64ec873b5df6 (block 4936091)
- contribute 0.25 tUSD8 tx #1: 0xc2d03c31d512caca7645e67fd2c17e280e1edb3a8989d3e79d0d01f0af56ff0e
- contribute 0.25 tUSD8 tx #2: 0x6364b6739cb73489adf831ba6287a28caba7e033aa77ec7025fd9e8734701bc2
- Pre-deadline check: raised = 500000, `isFunded` = true, `contributionOf` = 500000.
- claim tx: 0xadb1a2fe4729c6673298e3b03cf0f319fe0ed84e312dd84fc41197b0b4f31cbc (block 4937048, status 1; `Claimed` + ERC20 `Transfer` of 500000 = 0.50 tUSD8 confirmed in receipt logs)
- Post-claim check: `campaignOf` shows claimed = true, raised = 500000; creator (deployer) tUSD8 back up by exactly 0.50; Crowdfund balance 0 for this campaign.

### Campaign B — refund path (goal missed)

- Campaign ID: 0xc5a5cb1a01d8c2320fe83c91f860b07b0d4cbfbf8ee01177144ab0890c9f9274
- Goal 5.00 tUSD8 (5000000), deadline 1796469972 (~15 min), descriptionHash
  0xa28692b7838f66ca34f2fd61b056edf93a3622845c908fad13593fbeb531b0cf
- createCampaign tx: 0x6f91e009d5eaded3ab6cd88e827b0cff6fca57d7a6514870075ae7263e7ecf24 (block 4936084, `CampaignCreated` confirmed)
- contribute 0.25 tUSD8 tx: 0x2dcd8c6a093915d08bbfb2c04f70dfb043f489255e7ce133c2615f01cf426e3d
- Pre-deadline check: raised = 250000, `isFunded` = false.
- refund tx: 0x71f84563c7d9b0e540e2ffc7803fc11e3c709c0cb43d39791b0dfb6500200c30 (block 4937056, status 1; `Refunded` + ERC20 `Transfer` of 250000 = 0.25 tUSD8 confirmed in receipt logs)
- Post-refund check: backer (deployer) tUSD8 back up by exactly 0.25; Crowdfund tUSD8 balance = 0.

## Balances

| | tQDAY | tUSD8 |
|---|---|---|
| Before deploy (5 Des ~18:05 WIB) | 0.697738 | 3.25 |
| After deploy | 0.696845 | 3.25 |
| After create + approve + 3 contributes (pre-deadline) | ~0.6966 | 2.50 deployer / 0.75 held by Crowdfund |
| After claim + refund | **0.696083** | **3.25 deployer / 0 held by Crowdfund** |

Total tQDAY spent (deploy + 8 e2e txs): ~0.001655.

Net tUSD8 spent on e2e: 0 (deployer is creator and backer in both campaigns;
claim returns 0.50, refund returns 0.25). Only gas was spent.
