import type { Metadata } from "next";
import { addressUrl, links, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { GitHubIcon } from "@/components/Icons";
import { defaultNetwork, repoUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Docs" };

const HACKATHON_URL = "https://dorahacks.io/hackathon/qday/detail";
const DISCORD_URL = "https://discord.gg/bYPhjmrSfK";
const CROWDFUND_ADDRESS = defaultNetwork.crowdfund;
const CROWDFUND_DEPLOY_TX = "0x625724a3462dd9d0d3f863c8b9f103caff38ac3fa90a34f95f0552ec88a31322";

const sections = [
  { id: "what-is", label: "What AevumFund is" },
  { id: "campaign-flow", label: "How a campaign works" },
  { id: "claim-refund", label: "Claim and refund" },
  { id: "security", label: "Security notes" },
  { id: "quickstart", label: "Quickstart" },
  { id: "network", label: "Network details" },
  { id: "add-network", label: "Add Aevum to your wallet" },
  { id: "tokens", label: "Get test tokens" },
  { id: "deploy", label: "Deploy to Aevum" },
  { id: "differences", label: "Differences from Ethereum" },
  { id: "commands", label: "Commands" },
  { id: "submitting", label: "Submitting your project" },
  { id: "faq", label: "FAQ" },
];

function Code({ children }: { children: string }) {
  return (
    <pre className="code">
      <code>{children.trim()}</code>
    </pre>
  );
}

export default function DocsPage() {
  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">Docs</p>
          <h1>AevumFund — crowdfunding in tUSD8</h1>
          <p className="lede">
            Create a funding campaign, share the link, get backed in tUSD8 on Aevum testnet — standard or gasless. If the goal is reached
            by the deadline the creator claims the funds; if not, every backer gets a refund. The contract enforces both.
          </p>
        </div>
        <a className="btn secondary" href={repoUrl} target="_blank" rel="noreferrer">
          <GitHubIcon />
          View the code on GitHub
        </a>
      </div>

      <div className="notice warn">
        <strong>Judging counts activity on Aevum.</strong>
        <span>Contracts, contributions and transfers must happen on Aevum testnet. Settling only on another chain (for example x402 on Base) doesn&apos;t count.</span>
      </div>

      <div className="docs">
        <nav className="docs-toc" aria-label="On this page">
          <p className="docs-toc-title">On this page</p>
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.label}
            </a>
          ))}
        </nav>

        <article className="docs-body">
          <section id="what-is">
            <h2>What AevumFund is</h2>
            <p>
              AevumFund is a crowdfunding app on QDay Aevum testnet. A creator starts a campaign — a goal in <strong>tUSD8</strong>, a
              deadline, and a description — and the <code>Crowdfund</code> contract stores it on-chain. The creator shares a link (
              <code>/campaign/&lt;campaignId&gt;</code>); backers open it and contribute, either the standard way (approve + contribute, backer
              covers gas) or gasless (one EIP-3009 signature, a relayer submits it). The <code>Contributed</code> event is the proof.
            </p>
            <p>
              It is built on the Aevum Starter Kit and entered in the Aevum Builder Challenge #1 (Crowdfunding track). The challenge: build
              a payment app with the tUSD8 stablecoin on Aevum testnet. Fully online, solo or teams of 2 to 4. Submission deadline 11 Dec
              2026, 16:00 HKT (08:00 UTC); judging 12–14 Dec 2026; winners 15 Dec 2026. Full rules:{" "}
              <a href={HACKATHON_URL} target="_blank" rel="noreferrer">the DoraHacks challenge page</a>. They win over anything on this
              page.
            </p>
            <h3>The pages</h3>
            <ul>
              <li><strong>Campaigns</strong> — every campaign on-chain, with live goal, raised amount, progress and time left, plus the ones you created in this browser.</li>
              <li><strong>New campaign</strong> — <code>/campaigns/new</code> creates a campaign and takes you to its page.</li>
              <li><strong>Campaign</strong> — <code>/campaign/&lt;campaignId&gt;</code> reads the campaign from the chain and offers both contribution modes, plus claim / refund after the deadline.</li>
              <li><strong>Activity</strong> — every <code>Contributed</code>, <code>Claimed</code> and <code>Refunded</code> event from Crowdfund, newest first.</li>
            </ul>
            <h3>The contract</h3>
            <p>
              Crowdfund on Aevum testnet:{" "}
              {CROWDFUND_ADDRESS ? (
                <a href={addressUrl(CROWDFUND_ADDRESS)} target="_blank" rel="noreferrer">
                  <code className="wrap">{CROWDFUND_ADDRESS}</code>
                </a>
              ) : (
                <code>not configured — set NEXT_PUBLIC_CROWDFUND_AEVUM</code>
              )}
              . Deploy tx{" "}
              <a href={`${links.explorer}/tx/${CROWDFUND_DEPLOY_TX}`} target="_blank" rel="noreferrer">
                <code className="wrap">{CROWDFUND_DEPLOY_TX}</code>
              </a>
              . Full deploy record: <code>CROWDFUND-DEPLOY.md</code> in the repo.
            </p>
          </section>

          <section id="campaign-flow">
            <h2>How a campaign works</h2>
            <p>
              <code>Crowdfund</code> stores one campaign per id: creator, goal, raised amount, deadline, creation time, a hash of the
              description, and a claimed flag. The description itself never goes on-chain — only its <code>keccak256</code> hash. Each{" "}
              <code>campaignId</code> is 32 random bytes, hashed, so it can&apos;t be guessed.
            </p>
            <div className="grid-2">
              <div className="card">
                <h3>Standard</h3>
                <p className="sub">Two transactions. The backer pays gas.</p>
                <Code>{`
backer → approve(Crowdfund, amount)  → tUSD8
backer → contribute(campaignId, amount) → Crowdfund
         Crowdfund holds the tUSD8 until claim/refund
`}</Code>
              </div>
              <div className="card">
                <h3>Gasless</h3>
                <p className="sub">One signature. The backer needs no tQDAY.</p>
                <Code>{`
backer  signs ReceiveWithAuthorization (off-chain)
relayer → contributeWithAuthorization(...) → Crowdfund
          Crowdfund → receiveWithAuthorization
          tUSD8 → Crowdfund (held until claim/refund)
`}</Code>
              </div>
            </div>
            <p>
              Contributions vary, so unlike an invoice payment the gasless call takes an explicit <code>amount</code> — and the tUSD8
              contract enforces that it equals the signed value, so a relayer can&apos;t submit a different amount than the backer
              authorized. The relayer also checks the amount is &gt; 0, the campaign exists and hasn&apos;t ended, and the backer&apos;s
              EIP-3009 nonce for this campaign is still unused, before simulating and sending.
            </p>
            <p>Code to read, in order:</p>
            <ol>
              <li><code>contracts/src/Crowdfund.sol</code></li>
              <li><code>contracts/test/Crowdfund.t.sol</code>: every rule above as a test</li>
              <li><code>contracts/test/fork/CrowdfundFork.t.sol</code>: the same flows against the real tUSD8</li>
              <li><code>web/src/app/campaign/[id]/page.tsx</code>: both contribution modes in the UI, plus claim / refund</li>
              <li><code>web/src/app/api/relay/route.ts</code>: the relayer and its rails</li>
            </ol>
          </section>

          <section id="claim-refund">
            <h2>Claim and refund</h2>
            <p>Nothing moves until the deadline passes. Then exactly one of two things can happen, enforced by the contract:</p>
            <ul>
              <li>
                <strong>Goal reached (<code>raised &gt;= goal</code>):</strong> the creator — and only the creator — calls{" "}
                <code>claim(campaignId)</code> and receives the full raised amount, once. No partial claims. Backers can&apos;t refund a
                funded campaign.
              </li>
              <li>
                <strong>Goal missed (<code>raised &lt; goal</code>):</strong> every backer calls <code>refund(campaignId)</code> and gets
                back exactly what they contributed, once each. The creator gets nothing.
              </li>
            </ul>
            <p>
              Both are reentrancy-guarded with checks-effects-interactions. Claiming or refunding before the deadline reverts (
              <code>CampaignNotExpired</code>), claiming an unfunded campaign reverts (<code>NotFunded</code>), and refunding a funded one
              reverts (<code>AlreadyFunded</code>).
            </p>
          </section>

          <section id="security">
            <h2>Security notes</h2>
            <ul>
              <li>
                <strong>Goal and deadline enforced on-chain.</strong> The goal and deadline live in the contract. Contributions after the
                deadline revert (<code>CampaignExpired</code>), and a claim before the deadline reverts too.
              </li>
              <li>
                <strong>Claim or refund, never both.</strong> The outcome is decided by one comparison — raised vs goal at the deadline —
                and the contract enforces it: a funded campaign can&apos;t be refunded, an unfunded one can&apos;t be claimed.
              </li>
              <li>
                <strong>Unguessable ids.</strong> Campaign ids are <code>keccak256</code> of 32 random bytes. Nobody can enumerate or guess
                another creator&apos;s campaigns, and a campaign can&apos;t be created twice (<code>CampaignExists</code>).
              </li>
              <li>
                <strong>Signatures are bound to one campaign.</strong> The signed <code>nonce</code> must equal{" "}
                <code>Crowdfund.authorizationNonce(campaignId)</code>, and the signed <code>to</code> must be the Crowdfund address, so a
                signature can&apos;t be reused for a different campaign or spent as a plain transfer.{" "}
                <code>receiveWithAuthorization</code> (not <code>transferWithAuthorization</code>) means only Crowdfund can pull the funds, so
                nobody can front-run the signature into a plain transfer.
              </li>
              <li>
                <strong>One gasless contribution per backer per campaign.</strong> The nonce is <code>keccak256(Crowdfund, campaignId)</code> —
                the same for every backer of a campaign — and the token marks it used after the first gasless contribution, so a second
                gasless contribution from the same backer to the same campaign reverts at the token. The app tells the backer and switches
                them to Standard mode; further contributions always work the standard way.
              </li>
              <li>
                <strong>The relayer pays gas for anyone who calls it, so it has rails.</strong> Only{" "}
                <code>contributeWithAuthorization</code> on your Crowdfund, nothing else. Only amounts &gt; 0, only campaigns that exist
                and haven&apos;t ended, only unused EIP-3009 nonces. Skips campaigns already being submitted, and simulates before sending.
                Refuses anvil&apos;s public keys on a real network, caps the signature window at 1 hour, rate-limits per IP and per payer,
                and stops at a daily cap. The limits live in memory — fine for <code>next start</code> on one server; on serverless hosts
                move them to a shared store (Redis, your database). Set <code>TRUSTED_IP_HEADER</code> to your host&apos;s client-IP header.
              </li>
            </ul>
          </section>

          <section id="quickstart">
            <h2>Quickstart</h2>
            <p>
              Five minutes, no funds needed. You need Node 22+, pnpm and Foundry (<code>foundryup</code>).
            </p>
            <Code>{`
git clone --recursive ${repoUrl}.git
cd aevumfund
make install          # Solidity libs + JS packages
make check            # build, Shanghai opcode check, unit tests, fork tests
`}</Code>
            <p>Run the whole app against a local copy of Aevum, with the real tUSD8 and free test balances:</p>
            <Code>{`
# terminal 1: local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make fork

# terminal 2: deploy Crowdfund and give yourself test money
make deploy-crowdfund-fork            # prints the Crowdfund address
make deal TO=<your wallet address>    # 100 tUSD8 + 10 tQDAY, on the fork only

cp web/.env.example web/.env.local
#   NEXT_PUBLIC_NETWORKS=fork,aevum
#   NEXT_PUBLIC_CROWDFUND_FORK=<address from deploy-crowdfund-fork>
#   RELAYER_PRIVATE_KEY=<an anvil test key>   (optional: enables gasless mode)
make dev
`}</Code>
            <p>
              Use the <strong>Local fork / Aevum testnet</strong> switcher in the header. The first time you pick the fork, your wallet offers to
              add &quot;Aevum fork (local)&quot; as a new network. After that, switching is one click, and your real testnet network stays
              untouched.
            </p>
            <div className="card info">
              <h3>Why the fork has its own chain ID (440050)</h3>
              <p className="sub">
                It copies Aevum&apos;s state (accounts, balances, tUSD8), but anything you sign there, such as an EIP-3009 authorization or a
                permit, can&apos;t be replayed on the real testnet, and wallets never mix the two up. <code>make deploy-crowdfund-fork</code>{" "}
                also deploys from a random address nobody has the key to, so its contract addresses can&apos;t be claimed on the real testnet.
              </p>
            </div>
            <p>
              Any of anvil&apos;s default accounts works as a local relayer. Those keys are public, so the relayer refuses them on Aevum testnet: give it a fresh test wallet there. Want an empty
              chain instead? <code>make anvil</code> + <code>make deploy-local</code> deploys a <code>MockUSD8</code> that anyone can mint with{" "}
              <code>make mint</code>.
            </p>
          </section>

          <section id="network">
            <h2>Network details</h2>
            <div className="table-wrap">
              <table className="data docs-table">
                <tbody>
                  <tr><th scope="row">Network</th><td>QDay Aevum Testnet</td></tr>
                  <tr><th scope="row">Chain ID</th><td><code>44005</code></td></tr>
                  <tr><th scope="row">RPC</th><td><code>https://rpc-test.qday.info</code> (HTTPS only, no WebSocket)</td></tr>
                  <tr><th scope="row">Explorer</th><td><a href={links.explorer} target="_blank" rel="noreferrer">{links.explorer.replace("https://", "")}</a></td></tr>
                  <tr><th scope="row">Gas token</th><td>tQDAY (18 decimals), about 1 gwei. 1 tQDAY covers hundreds of contract calls.</td></tr>
                  <tr><th scope="row">EVM version</th><td><strong>Shanghai</strong></td></tr>
                  <tr><th scope="row">tUSD8</th><td><code className="wrap">{TUSD8_ADDRESS}</code><br />6 decimals, USDC-style: EIP-2612 <code>permit</code>, EIP-3009 signed transfers. EIP-712 domain <code>name: &quot;tUSD8&quot;</code>, <code>version: &quot;2&quot;</code>.</td></tr>
                  <tr><th scope="row">Multicall3</th><td><code className="wrap">0xcA11bde05977b3631167028862bE2a173976CA11</code></td></tr>
                </tbody>
              </table>
            </div>
            <p>
              All of this is exported from <code>@aevum-kit/aevum</code> (<code>packages/aevum/src/chain.ts</code> and <code>contracts.ts</code>).
            </p>
          </section>

          <section id="add-network">
            <h2>Add Aevum to your wallet</h2>
            <p>
              Aevum testnet is not in wallets by default, so the first time you connect you need to add it once.
              You do <strong>not</strong> need to type the RPC address yourself — the app asks your wallet to add it.
            </p>
            <ol>
              <li>Open AevumFund and connect your wallet (MetaMask, Rabby, or any injected wallet).</li>
              <li>
                If your wallet is on another network, the app shows &quot;Your wallet is on another network&quot; — click{" "}
                <strong>Switch network</strong> (or pick <strong>QDay Aevum Testnet</strong> in the network switcher in the header).
              </li>
              <li>Your wallet opens a confirmation to add the network. Check the details, then approve / add it.</li>
              <li>That&apos;s it — the app switches to Aevum and you can create campaigns and contribute.</li>
            </ol>
            <p>If your wallet asks for the details manually instead, use exactly these:</p>
            <div className="table-wrap">
              <table className="data docs-table">
                <tbody>
                  <tr><th scope="row">Network name</th><td>QDay Aevum Testnet</td></tr>
                  <tr><th scope="row">Chain ID</th><td><code>44005</code></td></tr>
                  <tr><th scope="row">RPC URL</th><td><code>https://rpc-test.qday.info</code></td></tr>
                  <tr><th scope="row">Currency symbol</th><td><code>tQDAY</code></td></tr>
                  <tr><th scope="row">Block explorer</th><td><code>https://explorer-test.qday.info</code></td></tr>
                </tbody>
              </table>
            </div>
            <h3>Rabby (mobile): the Add button is at the very bottom</h3>
            <p>
              In Rabby&apos;s add-network sheet the confirmation button sits at the very bottom of the sheet — scroll all the way
              down to find it. If the button still can&apos;t be tapped, first check your network list: the network may already
              have been added. As a fallback, add it manually in Rabby under Settings → Networks with the details above.
            </p>
            <p>
              Still stuck? Ask in the <a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a> help channel, or open an
              issue on the repo.
            </p>
          </section>
<section id="tokens">
            <h2>Get test tokens</h2>
            <ul>
              <li>
                <strong>Discord faucet (for challenge participants, recommended):</strong> enough to deploy and contribute, and no mainnet balance
                needed. See below.
              </li>
              <li>
                <strong>Web faucet:</strong>{" "}
                <a href={links.faucetWeb} target="_blank" rel="noreferrer">faucet.qday.info</a>. Check the page for its rules.
              </li>
              <li>
                <strong>Local fork:</strong> <code>make deal TO=&lt;address&gt;</code> for unlimited test balances. Nothing leaves your machine.
              </li>
            </ul>
            <p>1 tQDAY is plenty: deploying <code>Crowdfund</code> costs well under 0.01 tQDAY.</p>
            <h3>Discord faucet</h3>
            <ol>
              <li>
                Join the <a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a>.
              </li>
              <li>
                In <code>#verify</code>, react with ✅ to get the <strong>Verified</strong> role.
              </li>
              <li>
                Type <code>/faucet</code>, paste your wallet address, and send. The bot answers privately (only you see it) with the
                transaction links.
              </li>
            </ol>
            <ul>
              <li>You get <strong>1 tQDAY + 5 tUSD8</strong>, usually within a few seconds.</li>
              <li>
                <strong>Once per Discord account and once per address.</strong> Use the address you&apos;ll build with. Running out? Ask in
                the help channel.
              </li>
              <li>It works for Discord accounts that aren&apos;t brand new. If you can&apos;t claim, the bot says why.</li>
              <li>Unlike the web faucet, it doesn&apos;t check for an Ethereum mainnet balance, so a fresh testnet-only wallet works.</li>
            </ul>
          </section>

          <section id="deploy">
            <h2>Deploy to Aevum testnet</h2>
            <p>Keep your deployer key out of files and shell history. Foundry&apos;s encrypted keystore asks for the key once and a password each time:</p>
            <Code>{`
cast wallet import aevum-deployer --interactive   # paste the key of a TEST wallet
cast wallet address --account aevum-deployer      # fund this address from the faucet

make deploy-crowdfund-aevum ACCOUNT=aevum-deployer
`}</Code>
            <p>
              Then set <code>NEXT_PUBLIC_CROWDFUND_AEVUM</code> in <code>web/.env.local</code> and add <code>aevum</code> to{" "}
              <code>NEXT_PUBLIC_NETWORKS</code>. Only Crowdfund is deployed — the starter kit&apos;s <code>Checkout</code> and the
              AevumPay <code>InvoicePay</code> already exist on testnet and are not redeployed; AevumFund doesn&apos;t use them.
            </p>
            <p>
              <strong>Putting the app online:</strong> set <code>NEXT_PUBLIC_NETWORKS=aevum</code> only. With <code>fork</code> or{" "}
              <code>local</code> listed, visitors get a &quot;Local fork&quot; option that points at their own 127.0.0.1. Give the relayer its own
              wallet with a little tQDAY, and read the relayer notes in <a href="#security">Security notes</a>.
            </p>
            <div className="notice bad">
              <strong>Use a wallet made only for testing.</strong>
              <span>Never paste a private key into chat, an issue, or a committed file.</span>
            </div>
            <p>
              <strong>Contract verification</strong> on the explorer isn&apos;t working yet, so <code>forge verify-contract</code> fails for now.
              Put your contract addresses and a link to the exact commit in your README and submission instead.
            </p>
          </section>

          <section id="differences">
            <h2>Differences from Ethereum</h2>
            <div className="table-wrap">
              <table className="data docs-table wide">
                <thead>
                  <tr><th>Topic</th><th>What happens</th><th>What to do</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Shanghai EVM</strong></td>
                    <td>Cancun opcodes (<code>MCOPY</code>, <code>TSTORE</code>/<code>TLOAD</code>, blob ops) don&apos;t exist. Cancun bytecode deploys, then reverts with <code>invalid opcode</code>.</td>
                    <td>Keep <code>evm_version = &quot;shanghai&quot;</code>. <code>make build</code> runs <code>tools/check-shanghai.mjs</code>. Avoid OpenZeppelin&apos;s <code>*Transient</code> contracts.</td>
                  </tr>
                  <tr>
                    <td><strong>anvil hides it</strong></td>
                    <td>Plain <code>anvil --fork-url</code> runs Cancun, so bad bytecode passes local tests.</td>
                    <td>Always add <code>--hardfork shanghai</code> (the Makefile does).</td>
                  </tr>
                  <tr>
                    <td><strong>1,000-block log limit</strong></td>
                    <td><code>eth_getLogs</code> over more than 1,000 blocks fails.</td>
                    <td>Use <code>getLogsChunked</code> from <code>@aevum-kit/aevum</code>, starting from your deploy block.</td>
                  </tr>
                  <tr>
                    <td><strong>No WebSocket RPC</strong></td>
                    <td><code>watchContractEvent</code> over WS won&apos;t connect.</td>
                    <td>Poll over HTTPS (viem&apos;s default for <code>http()</code>).</td>
                  </tr>
                  <tr>
                    <td><strong>Explorer verification</strong></td>
                    <td>Not working yet.</td>
                    <td>Share addresses and the exact commit instead.</td>
                  </tr>
                  <tr>
                    <td><strong>Legacy transactions</strong></td>
                    <td>The kit&apos;s scripts and relayer send legacy (type 0) transactions, like QDay&apos;s own faucet.</td>
                    <td><code>--legacy</code> in <code>forge script</code>, <code>type: &quot;legacy&quot;</code> in viem.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="commands">
            <h2>Commands</h2>
            <Code>{`
make install        Fetch Solidity libs and JS packages
make build          Compile contracts and check they are Shanghai-safe
make test           Unit tests (local, no network)
make test-fork      Tests against the real tUSD8 on a local fork of Aevum
make check          Everything CI runs
make anvil          Empty local chain (31337) with Aevum's EVM rules
make fork           Local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
make deploy-local   Deploy MockUSD8 + Checkout to \`make anvil\`
make deploy-fork    Deploy Checkout (real tUSD8) to \`make fork\`
make deploy-aevum   Deploy Checkout to Aevum testnet (ACCOUNT=<keystore>)
make deploy-crowdfund-local   Deploy ONLY Crowdfund (MockUSD8) to \`make anvil\`
make deploy-crowdfund-fork    Deploy ONLY Crowdfund (real tUSD8) to \`make fork\`
make deploy-crowdfund-aevum   Deploy ONLY Crowdfund to Aevum testnet (ACCOUNT=<keystore>)
make mint           \`make anvil\` only: mint MockUSD8 (TO=, AMOUNT=)
make deal           \`make fork\` only: give TO tUSD8 and tQDAY
make dev            Start the web app
`}</Code>
            <p>
              Examples (copy <code>examples/.env.example</code> to <code>examples/.env</code> first):
            </p>
            <Code>{`
pnpm example check-setup      # chain, block, gas price and balances of ADDRESS
pnpm example pay-gasless      # BUYER_KEY signs, RELAYER_KEY submits
pnpm example read-payments    # every Paid event, 1,000 blocks at a time
`}</Code>
          </section>

          <section id="submitting">
            <h2>Submitting your project</h2>
            <p>What the challenge asks for:</p>
            <ul>
              <li><strong>Open-source code:</strong> a public GitHub repository with clean, readable code.</li>
              <li><strong>Aevum integration:</strong> evidence that your app runs on QDay infrastructure, for example your contracts or QDay dapps.</li>
              <li><strong>Live deployment:</strong> a working demo, a prototype interface, or a Docker image that runs the app.</li>
              <li><strong>Documentation:</strong> the problem you solve, your architecture, the core workflows, and the technologies you used.</li>
              <li><strong>Demo:</strong> the top 5 projects present a 3 to 5 minute live walkthrough on a video call.</li>
            </ul>
            <p>Make it easy for judges to check your on-chain activity:</p>
            <ul>
              <li>Contract addresses on Aevum testnet (<code>44005</code>), with explorer links.</li>
              <li>A link to the exact commit you deployed.</li>
              <li>A few transaction hashes that show your app working. The campaign and activity pages show them.</li>
            </ul>
            <h3>Before you submit</h3>
            <ul className="checklist">
              <li>Submitted before the deadline. Submit early; the portal gets slow at the end.</li>
              <li>The repo is public and opens in a logged-out browser.</li>
              <li>No private keys, <code>.env</code> files or API keys in the repo or its commit history.</li>
              <li>A stranger can run the project from your README.</li>
              <li>Contracts and contributions are on Aevum testnet, not another network.</li>
              <li>The demo link works without logging in.</li>
              <li>Every team member is listed and registered.</li>
              <li>The repo has an open-source license, and every template or snippet you reused is credited.</li>
            </ul>
            <h3 id="licenses">Licenses and credit</h3>
            <p>
              The organizers confirmed that boilerplate, scaffolding and templates are allowed, as long as their license permits the use.
              This kit is MIT licensed, so you can build on it.
            </p>
            <ul>
              <li>Put a permissive open-source license on your repo, usually MIT or Apache 2.0.</li>
              <li>
                If you start from this kit, keep its <code>LICENSE</code> file (or its copyright notice) and say so in your README, for example:
                &quot;Based on Aevum Starter Kit (MIT, PQA Labs)&quot;.
              </li>
              <li>Keep the original copyright and license headers in any file you copy from another project.</li>
              <li>Put a short comment above any code snippet you borrow, naming the source repo, author and license.</li>
              <li>
                List your third-party dependencies and their licenses in your README or a <code>NOTICE</code> file. This kit&apos;s{" "}
                <a href={`${repoUrl}/blob/main/NOTICE.md`} target="_blank" rel="noreferrer">NOTICE.md</a> shows one way to do it.
              </li>
              <li>If you copy a whole directory or library, keep its original <code>LICENSE</code> file in that folder.</li>
            </ul>
          </section>

          <section id="faq">
            <h2>FAQ</h2>
            <dl className="faq">
              <dt>What happens if a campaign misses its goal?</dt>
              <dd>Every backer can refund exactly what they contributed, after the deadline. The creator gets nothing. The contract enforces it — a funded campaign can&apos;t be refunded, an unfunded one can&apos;t be claimed.</dd>
              <dt>Can I contribute twice to the same campaign?</dt>
              <dd>Yes, as many times as you like the standard way (approve + contribute). Gasless works once per backer per campaign: the EIP-3009 nonce is per campaign, and the token marks it used after the first gasless contribution.</dd>
              <dt>Can a backer underpay a campaign?</dt>
              <dd>There is no fixed price to underpay — every contribution adds to the raised amount exactly as sent. The goal is only a threshold: the campaign is funded when raised reaches it by the deadline.</dd>
              <dt>Can I use account abstraction?</dt>
              <dd>It isn&apos;t required for this challenge, and there&apos;s no officially supported bundler or paymaster. A normal wallet plus tUSD8 contributions is enough. To spare users gas, use gasless mode in this app (EIP-3009 with a relayer).</dd>
              <dt>Can I use Hardhat?</dt>
              <dd>Yes. Set <code>evmVersion: &quot;shanghai&quot;</code> in the Solidity settings, and <code>hardfork: &quot;shanghai&quot;</code> for the Hardhat network.</dd>
              <dt>My transaction fails with invalid opcode.</dt>
              <dd>You compiled for Cancun. See <a href="#differences">Differences from Ethereum</a>.</dd>
              <dt>eth_getLogs errors on a big range.</dt>
              <dd>Split it into 1,000-block chunks with <code>getLogsChunked</code>.</dd>
              <dt>Can I deploy to Sepolia or another testnet?</dt>
              <dd>Not for the challenge. Contracts and contributions must be on Aevum testnet (<code>44005</code>).</dd>
              <dt>Can I pay gas in tUSD8?</dt>
              <dd>Not out of the box: there&apos;s no public paymaster that takes tUSD8 yet. Gasless mode (a relayer pays the tQDAY) is the way to spare users gas today.</dd>
              <dt>Which explorer?</dt>
              <dd><a href={links.explorer} target="_blank" rel="noreferrer">{links.explorer.replace("https://", "")}</a>. explorer.qday.io is mainnet.</dd>
              <dt>Where do I ask for help?</dt>
              <dd>
                In the <a href={DISCORD_URL} target="_blank" rel="noreferrer">QDay Discord</a>&apos;s Builder Challenge channels (verify first
                to see them). The team answers Monday to Friday, 10:00 to 18:00 HKT (02:00 to 10:00 UTC).
              </dd>
              <dt>The web faucet says &quot;address not eligible&quot;.</dt>
              <dd>The web faucet only pays addresses that hold a little ETH, USDT or USDC on Ethereum mainnet. Use the Discord faucet instead.</dd>
            </dl>
          </section>

          <p className="fine">
            Source and full README: <a href={repoUrl} target="_blank" rel="noreferrer">{repoUrl.replace("https://", "")}</a>. QDay&apos;s general
            guide: <a href={links.docs} target="_blank" rel="noreferrer">{links.docs.replace("https://", "")}</a>. Based on Aevum Starter Kit
            (MIT, PQA Labs).
          </p>
        </article>
      </div>
    </main>
  );
}
