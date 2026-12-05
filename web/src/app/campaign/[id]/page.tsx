"use client";

import {
  addressUrl,
  authorizationWindow,
  crowdfundAbi,
  crowdfundTypedData,
  eip3009Abi,
  erc20Abi,
  getLogsChunked,
  txUrl,
} from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { formatUnits, getAbiItem, type Hash, type Hex, type PublicClient } from "viem";
import { useAccount, useConfig, usePublicClient, useReadContract } from "wagmi";
import { readContract, signTypedData, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { CheckIcon } from "@/components/Icons";
import { useToken } from "@/components/useToken";
import { explain } from "@/lib/errors";
import {
  CAMPAIGN_STATE_LABEL,
  campaignState,
  formatAmount,
  isCampaignId,
  loadStoredCampaigns,
  parseAmountToUnits,
  short,
  shortCampaignId,
  timeLeftText,
  useNow,
  ZERO_ADDRESS,
} from "@/lib/campaign";
import { useNetwork } from "@/lib/network";

type Mode = "gasless" | "standard";
type Phase = "idle" | "working" | "done" | "error";

const STEPS: Record<Mode, { title: string; who: string }[]> = {
  gasless: [
    { title: "Sign contribution authorization", who: "EIP-3009 · your wallet signs, no gas" },
    { title: "Relayer submits transaction", who: "contributeWithAuthorization · the relayer pays gas" },
    { title: "Confirmed on Aevum", who: "The Contributed event is your proof" },
  ],
  standard: [
    { title: "Approve tUSD8", who: "approve(Crowdfund, exact amount) · you pay gas" },
    { title: "Contribute", who: "Crowdfund.contribute(campaignId, amount) · you pay gas" },
    { title: "Confirmed on Aevum", who: "The Contributed event is your proof" },
  ],
};

export default function CampaignPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const crowdfundAddress = net.crowdfund;
  const deployBlock = net.deployBlock;
  const hasExplorer = net.hasExplorer;
  const config = useConfig();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;
  const token = useToken();
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;
  const now = useNow();

  const params = useParams<{ id: string }>();
  const campaignId = params.id;
  const validId = isCampaignId(campaignId);
  const [meta, setMeta] = useState<{ title: string; description: string } | null>(null);
  useEffect(() => {
    if (!validId) return;
    const found = loadStoredCampaigns().find((c) => c.id.toLowerCase() === campaignId.toLowerCase());
    if (found) setMeta({ title: found.title, description: found.description });
  }, [campaignId, validId]);

  const [mode, setMode] = useState<Mode>("gasless");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hash | null>(null);
  const [block, setBlock] = useState<bigint | null>(null);
  const [contributedAmount, setContributedAmount] = useState(0n);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimDone, setClaimDone] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundDone, setRefundDone] = useState(false);

  const relay = useQuery({
    queryKey: ["relay-status", appChain.id],
    queryFn: async () =>
      (await fetch(`/api/relay?chainId=${appChain.id}`)).json() as Promise<{ enabled: boolean; relayer: string | null; crowdfund: string | null }>,
  });
  const gaslessAvailable = relay.data?.enabled ?? false;
  useEffect(() => {
    if (relay.data) setMode(relay.data.enabled ? "gasless" : "standard");
  }, [relay.data]);

  const campaign = useReadContract({
    address: crowdfundAddress,
    abi: crowdfundAbi,
    functionName: "campaignOf",
    args: validId ? [campaignId as Hex] : undefined,
    chainId: appChain.id,
    query: { enabled: validId && Boolean(crowdfundAddress), refetchInterval: 15_000 },
  });
  const myContribution = useReadContract({
    address: crowdfundAddress,
    abi: crowdfundAbi,
    functionName: "contributionOf",
    args: validId && address ? [campaignId as Hex, address] : undefined,
    chainId: appChain.id,
    query: { enabled: validId && Boolean(crowdfundAddress) && Boolean(address), refetchInterval: 15_000 },
  });
  const balance = useReadContract({
    address: token.address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: appChain.id,
    query: { enabled: onChain && Boolean(token.address) },
  });

  // One gasless contribution per backer per campaign: the EIP-3009 nonce is
  // keccak256(Crowdfund, campaignId), so the token marks it used after the first one.
  const gaslessUsed = useQuery({
    queryKey: ["gasless-used", appChain.id, crowdfundAddress, campaignId, address],
    enabled: Boolean(client && crowdfundAddress && token.address && address && validId),
    queryFn: async () => {
      const nonce = await client!.readContract({ address: crowdfundAddress!, abi: crowdfundAbi, functionName: "authorizationNonce", args: [campaignId as Hex] });
      return client!.readContract({ address: token.address!, abi: eip3009Abi, functionName: "authorizationState", args: [address!, nonce] });
    },
  });
  const gaslessAlreadyUsed = gaslessUsed.data === true;

  // Has this backer already refunded? The contract keeps no view for it — read the event.
  const refunded = useQuery({
    queryKey: ["refunded", appChain.id, crowdfundAddress, campaignId, address],
    enabled: Boolean(client && crowdfundAddress && address && validId),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      let from = head > 20_000n ? head - 20_000n + 1n : 0n;
      if (deployBlock !== undefined && deployBlock > from) from = deployBlock;
      const result = await getLogsChunked(client!, {
        address: crowdfundAddress!,
        event: getAbiItem({ abi: crowdfundAbi, name: "Refunded" }),
        args: { campaignId: campaignId as Hex, backer: address! },
        fromBlock: from,
        toBlock: head,
      });
      return result.length > 0;
    },
  });

  const c = campaign.data;
  const exists = Boolean(c && c.creator !== ZERO_ADDRESS);
  const goal = c?.goal ?? 0n;
  const raised = c?.raised ?? 0n;
  const deadline = c?.deadline ?? 0n;
  const claimed = c?.claimed ?? false;
  const creator = c?.creator;
  const nowSeconds = BigInt(Math.floor(now / 1000));
  const expired = deadline !== 0n && nowSeconds > deadline;
  const funded = raised >= goal && goal > 0n;
  const state = exists ? campaignState(raised, goal, deadline, claimed, nowSeconds) : "active";
  const isCreator = Boolean(address && creator && address.toLowerCase() === creator.toLowerCase());
  const myAmount = myContribution.data ?? 0n;
  const alreadyRefunded = refunded.data === true;
  const loading = campaign.isLoading || myContribution.isLoading;
  const pct = goal > 0n ? Math.min(100, Number((raised * 10000n) / goal) / 100) : 0;

  let amountUnits = 0n;
  let amountError: string | null = null;
  try {
    amountUnits = amount.trim() ? parseAmountToUnits(amount) : 0n;
  } catch (e) {
    amountError = e instanceof Error ? e.message : "Invalid amount.";
  }
  const enoughBalance = balance.data === undefined || balance.data >= amountUnits;
  const busy = phase === "working";
  const isDone = phase === "done";
  const canContribute = exists && !expired && amountUnits > 0n && !amountError;

  function reset(nextMode = mode) {
    setMode(nextMode);
    setStep(0);
    setPhase("idle");
    setError(null);
    setTxHash(null);
    setBlock(null);
  }

  async function contributeGasless() {
    if (!address || !crowdfundAddress || !token.address || !validId) return;
    // 1. Sign. The nonce comes from the contract and ties this signature to this campaign.
    const nonce = await readContract(config, { address: crowdfundAddress, abi: crowdfundAbi, functionName: "authorizationNonce", args: [campaignId as Hex], chainId: appChain.id });
    const { validAfter, validBefore } = authorizationWindow(600);
    const signature = await signTypedData(config, {
      account: address,
      ...crowdfundTypedData(appChain.id, token.address, { from: address, to: crowdfundAddress, value: amountUnits, validAfter, validBefore, nonce }),
    });
    setStep(1);
    // 2. Hand it to the relayer (web/src/app/api/relay/route.ts).
    const res = await fetch("/api/relay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chainId: appChain.id,
        campaignId,
        from: address,
        amount: amountUnits.toString(),
        validAfter: validAfter.toString(),
        validBefore: validBefore.toString(),
        signature,
      }),
    });
    const data = (await res.json()) as { hash?: Hash; error?: string };
    if (!res.ok || !data.hash) throw new Error(data.error ?? "The relayer didn't accept the contribution.");
    setTxHash(data.hash);
    setStep(2);
    return data.hash;
  }

  async function contributeStandard() {
    if (!address || !crowdfundAddress || !token.address || !validId) return;
    // 1. Approve exactly the contribution amount, never an unlimited amount.
    const allowance = await readContract(config, { address: token.address, abi: erc20Abi, functionName: "allowance", args: [address, crowdfundAddress], chainId: appChain.id });
    if (allowance < amountUnits) {
      const approveHash = await writeContract(config, { address: token.address, abi: erc20Abi, functionName: "approve", args: [crowdfundAddress, amountUnits], chainId: appChain.id });
      await waitForTransactionReceipt(config, { hash: approveHash, chainId: appChain.id });
    }
    setStep(1);
    // 2. Contribute. Simulate first: a revert shows up here with its reason, before the wallet asks for gas.
    const { request } = await simulateContract(config, { account: address, address: crowdfundAddress, abi: crowdfundAbi, functionName: "contribute", args: [campaignId as Hex, amountUnits], chainId: appChain.id });
    const hash = await writeContract(config, request);
    setTxHash(hash);
    setStep(2);
    return hash;
  }

  async function onContribute() {
    setError(null);
    setPhase("working");
    setStep(0);
    try {
      const hash = mode === "gasless" ? await contributeGasless() : await contributeStandard();
      if (!hash) throw new Error("Connect your wallet first.");
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. Nothing was charged.");
      setBlock(receipt.blockNumber);
      setStep(3);
      setPhase("done");
      setContributedAmount(amountUnits);
      setAmount("");
      balance.refetch();
      campaign.refetch();
      myContribution.refetch();
      gaslessUsed.refetch();
    } catch (e) {
      setError(explain(e));
      setPhase("error");
    }
  }

  async function onClaim() {
    if (!address || !crowdfundAddress || !validId) return;
    setClaimError(null);
    setClaimBusy(true);
    try {
      const { request } = await simulateContract(config, { account: address, address: crowdfundAddress, abi: crowdfundAbi, functionName: "claim", args: [campaignId as Hex], chainId: appChain.id });
      const hash = await writeContract(config, request);
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. Nothing was claimed.");
      setClaimDone(true);
      campaign.refetch();
    } catch (e) {
      setClaimError(explain(e));
    } finally {
      setClaimBusy(false);
    }
  }

  async function onRefund() {
    if (!address || !crowdfundAddress || !validId) return;
    setRefundError(null);
    setRefundBusy(true);
    try {
      const { request } = await simulateContract(config, { account: address, address: crowdfundAddress, abi: crowdfundAbi, functionName: "refund", args: [campaignId as Hex], chainId: appChain.id });
      const hash = await writeContract(config, request);
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. Nothing was refunded.");
      setRefundDone(true);
      myContribution.refetch();
      refunded.refetch();
      balance.refetch();
    } catch (e) {
      setRefundError(explain(e));
    } finally {
      setRefundBusy(false);
    }
  }

  if (!validId) {
    return (
      <main className="shell">
        <h1>Campaign not found</h1>
        <p className="lede">That campaign id isn&apos;t valid. Campaign ids are 32-byte hex values (0x + 64 characters).</p>
        <Link href="/" className="btn secondary">
          Browse campaigns
        </Link>
      </main>
    );
  }

  const claimable = isCreator && expired && funded && !claimed;
  const refundable = expired && !funded && myAmount > 0n && !alreadyRefunded && !refundDone;

  const cta = (() => {
    if (!isConnected) return "Connect a wallet to contribute";
    if (!onChain) return "Switch network to contribute";
    if (!crowdfundAddress) return "Crowdfund isn't deployed on this network";
    if (phase === "done") return "Contributed ✓";
    if (phase === "error") return mode === "gasless" ? "Sign again" : "Try again";
    if (busy) return ["Check your wallet…", mode === "gasless" ? "Waiting for relayer…" : "Check your wallet…", "Confirming…"][step] ?? "Working…";
    return mode === "gasless"
      ? `Sign & contribute ${formatAmount(amountUnits, token.decimals)} ${token.symbol}`
      : `Approve & contribute ${formatAmount(amountUnits, token.decimals)} ${token.symbol}`;
  })();
  const ctaDisabled =
    !onChain || !crowdfundAddress || busy || !exists || expired || !canContribute || (!enoughBalance && !isDone) || (mode === "gasless" && gaslessAlreadyUsed);

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">AevumFund · Campaign {shortCampaignId(campaignId as Hex)}</p>
          <h1>{meta?.title ?? `Campaign ${shortCampaignId(campaignId as Hex)}`}</h1>
          <p className="lede">
            {meta?.description ??
              "Goal, raised amount, deadline and creator are read from the chain. The title and description above come from this browser — they were never stored on-chain, only their hash was."}
          </p>
        </div>
      </div>

      {!crowdfundAddress ? (
        <div className="card empty">
          No Crowdfund configured for {net.label}. Set <code>NEXT_PUBLIC_CROWDFUND_{net.key.toUpperCase()}</code> in{" "}
          <code>web/.env.local</code>.
        </div>
      ) : loading ? (
        <div className="card empty">Reading the campaign from {appChain.name}…</div>
      ) : campaign.isError || !exists ? (
        <div className="card stack">
          <span className="status-pill warn">Campaign not found</span>
          <p style={{ color: "var(--text-muted)" }}>
            No campaign with this id exists on {appChain.name}. Check the link — or the campaign may be on another network. Use the network
            switcher in the header to check.
          </p>
          <Link href="/" className="btn secondary">
            Browse campaigns
          </Link>
        </div>
      ) : (
        <>
          <div className="row">
            <section className="card stack" aria-label="Campaign" style={{ flex: "1 1 340px" }}>
              <div className="check-top" style={{ alignItems: "center" }}>
                <h2>{meta?.title ?? shortCampaignId(campaignId as Hex)}</h2>
                <span className={`status-pill ${state === "active" || state === "funded" || state === "claimed" ? "good" : "warn"}`}>
                  {CAMPAIGN_STATE_LABEL[state]}
                </span>
              </div>
              {meta?.description && <p style={{ marginBottom: 0 }}>{meta.description}</p>}
              <div className="progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Funding progress">
                <span style={{ width: `${pct}%` }} />
              </div>
              <div className="receipt-amount" style={{ fontSize: 40 }}>
                {formatAmount(raised, token.decimals)}{" "}
                <small style={{ fontSize: "0.4em", color: "var(--text-muted)" }}>
                  / {formatAmount(goal, token.decimals)} {token.symbol}
                </small>
              </div>
              <dl className="kv" style={{ fontSize: 13 }}>
                <dt>Creator</dt>
                <dd>
                  {creator && hasExplorer ? (
                    <a href={addressUrl(creator)} target="_blank" rel="noreferrer">
                      {creator}
                    </a>
                  ) : (
                    creator
                  )}
                </dd>
                <dt>Deadline</dt>
                <dd>
                  {new Date(Number(deadline) * 1000).toLocaleString()} · {timeLeftText(deadline, now)}
                </dd>
                <dt>Your contribution</dt>
                <dd>
                  {address
                    ? `${formatUnits(myAmount, token.decimals)} ${token.symbol}${alreadyRefunded ? " (refunded ✓)" : ""}`
                    : "Connect a wallet to see yours"}
                </dd>
                <dt>Your balance</dt>
                <dd>{balance.data !== undefined ? `${formatUnits(balance.data, token.decimals)} ${token.symbol}` : "—"}</dd>
              </dl>
              {expired && !funded && (
                <div className="notice warn" role="status">
                  <strong>This campaign ended without reaching its goal</strong>
                  <span>Backers can refund exactly what they contributed. The creator gets nothing.</span>
                </div>
              )}
              {expired && funded && !claimed && (
                <div className="notice good" role="status">
                  <strong>This campaign reached its goal</strong>
                  <span>The creator can now claim the full raised amount.</span>
                </div>
              )}
              {claimed && (
                <div className="notice good" role="status">
                  <strong>Claimed ✓</strong>
                  <span>The creator received the full raised amount of {formatAmount(raised, token.decimals)} {token.symbol}.</span>
                </div>
              )}

              {(claimable || refundable || claimDone || refundDone) && (
                <div className="stack" style={{ gap: 12 }}>
                  {claimable && (
                    <>
                      <button type="button" className="btn big block" disabled={claimBusy || !onChain} onClick={onClaim}>
                        {claimBusy ? "Check your wallet…" : `Claim ${formatAmount(raised, token.decimals)} ${token.symbol}`}
                      </button>
                      <p className="fine">You created this campaign and it reached its goal. Claiming sends the full raised amount to you.</p>
                    </>
                  )}
                  {claimDone && (
                    <div className="notice good" role="status">
                      <strong>Claimed ✓</strong>
                      <span>The full raised amount is on its way to you.</span>
                    </div>
                  )}
                  {refundable && (
                    <>
                      <button type="button" className="btn big block" disabled={refundBusy || !onChain} onClick={onRefund}>
                        {refundBusy ? "Check your wallet…" : `Refund my ${formatAmount(myAmount, token.decimals)} ${token.symbol}`}
                      </button>
                      <p className="fine">The goal wasn&apos;t reached, so you get exactly what you contributed back.</p>
                    </>
                  )}
                  {refundDone && (
                    <div className="notice good" role="status">
                      <strong>Refunded ✓</strong>
                      <span>Your contribution of {formatAmount(myAmount, token.decimals)} {token.symbol} is back in your wallet.</span>
                    </div>
                  )}
                  {claimError && (
                    <div className="notice bad" role="alert">
                      <strong>Claim didn&apos;t go through</strong>
                      <span>{claimError}</span>
                    </div>
                  )}
                  {refundError && (
                    <div className="notice bad" role="alert">
                      <strong>Refund didn&apos;t go through</strong>
                      <span>{refundError}</span>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="card stack" aria-label="Contribute" style={{ flex: "1.3 1 420px" }}>
              <h2>Contribute</h2>
              <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontWeight: 600 }}>Amount ({token.symbol})</span>
                <input
                  className="field"
                  inputMode="decimal"
                  placeholder="1.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={busy || expired}
                />
              </label>
              {amountError && (
                <div className="notice bad" role="alert">
                  <span>{amountError}</span>
                </div>
              )}

              <div className="modes" role="radiogroup" aria-label="Contribution mode">
                {(
                  [
                    {
                      id: "gasless",
                      title: "Gasless",
                      tag: "EIP-3009",
                      desc: gaslessAlreadyUsed
                        ? "Already used for this campaign — one gasless contribution per backer per campaign. Use Standard for another."
                        : gaslessAvailable
                          ? "Sign once. A relayer submits it. You need no tQDAY."
                          : "Off: set RELAYER_PRIVATE_KEY in web/.env.local to enable.",
                    },
                    { id: "standard", title: "Standard", tag: "approve + contribute", desc: "Two wallet transactions. You pay gas in tQDAY." },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    className="mode"
                    aria-checked={mode === m.id}
                    disabled={busy || (m.id === "gasless" && (!gaslessAvailable || gaslessAlreadyUsed))}
                    onClick={() => reset(m.id)}
                  >
                    <span className="mode-top">
                      {m.title}
                      <span className="tag">{m.tag}</span>
                    </span>
                    <span className="mode-desc">{m.desc}</span>
                  </button>
                ))}
              </div>

              <ol className="steps">
                {STEPS[mode].map((s, i) => {
                  const done = step > i;
                  const active = busy && step === i;
                  return (
                    <li key={s.title} className={`step ${done ? "done" : active ? "active" : ""}`}>
                      <div className="step-dot">{done ? <CheckIcon /> : i + 1}</div>
                      <div className="step-body">
                        <div className="step-top">
                          <span className="step-title">{s.title}</span>
                          <span className="step-state">{done ? "Done" : active ? "In progress…" : "Waiting"}</span>
                        </div>
                        <p className="step-who">{s.who}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              {expired && (
                <div className="notice warn" role="status">
                  <strong>This campaign has ended</strong>
                  <span>It can no longer take contributions. {funded ? "The creator can claim the funds." : "Backers can refund."}</span>
                </div>
              )}

              {!enoughBalance && !isDone && amountUnits > 0n && (
                <div className="notice warn" role="status">
                  <strong>Not enough {token.symbol}</strong>
                  <span>
                    You need {formatAmount(amountUnits, token.decimals)} {token.symbol}. See the{" "}
                    <Link href="/docs#tokens">Docs</Link> page for how to get test tokens.
                  </span>
                </div>
              )}

              {error && (
                <div className="notice bad" role="alert">
                  <strong>Contribution didn&apos;t go through</strong>
                  <span>{error}</span>
                </div>
              )}

              {phase === "done" && txHash && (
                <div className="notice good" role="status">
                  <div className="row-between">
                    <strong>
                      Contributed {formatAmount(contributedAmount, token.decimals)} {token.symbol}
                      {block !== null ? ` · confirmed in block ${block.toLocaleString("en-US")}` : ""}
                    </strong>
                    <span style={{ display: "flex", gap: 16 }}>
                      {hasExplorer && (
                        <a href={txUrl(txHash)} target="_blank" rel="noreferrer">
                          Explorer
                        </a>
                      )}
                      <Link href="/activity">Activity</Link>
                    </span>
                  </div>
                </div>
              )}

              <button type="button" className="btn big block" disabled={ctaDisabled} onClick={onContribute}>
                {cta}
              </button>
              <p className="fine">
                {mode === "gasless"
                  ? "The signature is valid for 10 minutes, for this exact amount, and only for this campaign. One gasless contribution per backer per campaign — the next one uses Standard mode."
                  : "The approval is for the exact contribution amount, never unlimited. The contract pulls exactly that amount."}
              </p>
            </section>
          </div>
        </>
      )}
    </main>
  );
}
