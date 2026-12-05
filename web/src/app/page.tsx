"use client";

import { addressUrl, crowdfundAbi, getLogsChunked, links, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatUnits, getAbiItem, type Hex, type PublicClient } from "viem";
import { usePublicClient } from "wagmi";
import { useReadContracts } from "wagmi";
import { useToken } from "@/components/useToken";
import {
  CAMPAIGN_STATE_LABEL,
  campaignState,
  loadStoredCampaigns,
  short,
  shortCampaignId,
  timeLeftText,
  useNow,
  type StoredCampaign,
} from "@/lib/campaign";
import { useNetwork } from "@/lib/network";

const STEPS = [
  {
    n: 1,
    title: "Create a campaign",
    text: "Set a goal in tUSD8, a deadline, and a description. Your wallet writes the campaign to Crowdfund — the goal and deadline live on-chain, not in a database.",
  },
  {
    n: 2,
    title: "Share the link",
    text: "Every campaign gets a link like /campaign/0x… — send it to your backers by chat, email, or QR code. The id is random and unguessable.",
  },
  {
    n: 3,
    title: "Back it, standard or gasless",
    text: "Backers approve the amount and contribute, or sign once (EIP-3009) and a relayer submits it — no gas needed from the backer.",
  },
  {
    n: 4,
    title: "Claim or refund after the deadline",
    text: "Goal reached: the creator claims the full raised amount. Goal missed: every backer refunds exactly what they contributed. The contract enforces both.",
  },
];

interface CampaignRowData {
  id: Hex;
  creator: string;
  goal: bigint;
  raised: bigint;
  deadline: bigint;
  claimed: boolean;
}

function CampaignRow({ data, meta, now }: { data: CampaignRowData; meta?: StoredCampaign; now: number }) {
  const token = useToken();
  const state = campaignState(data.raised, data.goal, data.deadline, data.claimed, BigInt(Math.floor(now / 1000)));
  const pct = data.goal > 0n ? Math.min(100, Number((data.raised * 10000n) / data.goal) / 100) : 0;
  return (
    <div style={{ padding: "18px 20px", borderTop: "1px solid var(--line)" }}>
      <div className="check-top" style={{ alignItems: "center" }}>
        <Link href={`/campaign/${data.id}`} className="mono" style={{ fontWeight: 600 }}>
          {meta?.title ?? shortCampaignId(data.id)}
        </Link>
        <span className={`status-pill ${state === "active" || state === "funded" || state === "claimed" ? "good" : "warn"}`}>
          {CAMPAIGN_STATE_LABEL[state]}
        </span>
      </div>
      <p style={{ marginTop: 6, marginBottom: 10 }}>{meta?.description ?? `Campaign ${shortCampaignId(data.id)} · created by ${short(data.creator)}`}</p>
      <div className="progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Funding progress">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="fine" style={{ marginTop: 8, marginBottom: 0 }}>
        <span className="num">
          {formatUnits(data.raised, token.decimals)} / {formatUnits(data.goal, token.decimals)} {token.symbol}
        </span>
        {" · "}
        {timeLeftText(data.deadline, now)}
        {" · deadline "}
        {new Date(Number(data.deadline) * 1000).toLocaleString()}
      </p>
    </div>
  );
}

export default function HomePage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const crowdfundAddress = net.crowdfund;
  const deployBlock = net.deployBlock;
  const hasExplorer = net.hasExplorer;
  const token = useToken();
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;
  const now = useNow();
  const [stored, setStored] = useState<StoredCampaign[]>([]);
  const [progress, setProgress] = useState(0);

  useEffect(() => setStored(loadStoredCampaigns()), []);

  const created = useQuery({
    queryKey: ["campaign-created-logs", appChain.id, crowdfundAddress],
    enabled: Boolean(client && crowdfundAddress),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      let from = head > 20_000n ? head - 20_000n + 1n : 0n;
      if (deployBlock !== undefined && deployBlock > from) from = deployBlock;
      setProgress(0);
      const result = await getLogsChunked(client!, {
        address: crowdfundAddress!,
        event: getAbiItem({ abi: crowdfundAbi, name: "CampaignCreated" }),
        fromBlock: from,
        toBlock: head,
        onProgress: (done, total) => setProgress(total ? Number((done * 100n) / total) : 100),
      });
      return { from, head, ids: [...result].reverse().map((l) => l.args.campaignId as Hex) };
    },
  });

  const metaById = useMemo(() => {
    const m = new Map<string, StoredCampaign>();
    for (const c of stored) m.set(c.id.toLowerCase(), c);
    return m;
  }, [stored]);

  const ids = useMemo(() => {
    const seen = new Set<string>();
    const out: Hex[] = [];
    for (const id of [...(created.data?.ids ?? []), ...stored.map((c) => c.id)]) {
      const k = id.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(id);
      }
    }
    return out;
  }, [created.data, stored]);

  const statuses = useReadContracts({
    contracts: crowdfundAddress
      ? ids.map((id) => ({ address: crowdfundAddress, abi: crowdfundAbi, functionName: "campaignOf", args: [id], chainId: appChain.id }) as const)
      : [],
    query: { enabled: Boolean(crowdfundAddress) && ids.length > 0 },
  });

  const rows: CampaignRowData[] = ids
    .map((id, i) => {
      const c = statuses.data?.[i]?.result as
        | { creator: string; goal: bigint; raised: bigint; deadline: bigint; createdAt: bigint; descriptionHash: Hex; claimed: boolean }
        | undefined;
      if (!c || c.creator === "0x0000000000000000000000000000000000000000") return null;
      return { id, creator: c.creator, goal: c.goal, raised: c.raised, deadline: c.deadline, claimed: c.claimed };
    })
    .filter((r): r is CampaignRowData => r !== null);

  const totalRaised = rows.reduce((sum, r) => sum + r.raised, 0n);

  return (
    <main className="shell">
      <section className="page-head">
        <div>
          <p className="eyebrow">Crowdfunding · tUSD8 · QDay Aevum testnet</p>
          <h1>Fund what matters, in tUSD8.</h1>
          <p className="lede">
            AevumFund turns a funding goal into a campaign: create it, share the link, and get backed — standard or gasless. If the goal is
            reached by the deadline the creator claims the funds; if not, every backer gets a refund. The contract enforces both.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 24 }}>
            <Link href="/campaigns/new" className="btn big">
              Start a campaign
            </Link>
            <Link href="/docs" className="btn secondary big">
              How it works
            </Link>
          </div>
        </div>
        <div className="card" style={{ minWidth: 280 }}>
          <h2>Live on {appChain.name}</h2>
          <p className="sub">Chain {appChain.id} · tUSD8 · 6 decimals</p>
          <dl className="kv">
            <dt>Crowdfund</dt>
            <dd>
              {crowdfundAddress ? (
                hasExplorer ? (
                  <a href={addressUrl(crowdfundAddress)} target="_blank" rel="noreferrer">
                    {short(crowdfundAddress)}
                  </a>
                ) : (
                  short(crowdfundAddress)
                )
              ) : (
                "not deployed"
              )}
            </dd>
            <dt>tUSD8</dt>
            <dd>{short(TUSD8_ADDRESS)}</dd>
            <dt>Explorer</dt>
            <dd>{net.hasExplorer ? links.explorer.replace("https://", "") : "none (local chain)"}</dd>
          </dl>
          {!crowdfundAddress && (
            <p className="fine" style={{ marginTop: 12 }}>
              Deploy Crowdfund with <code>make deploy-crowdfund-aevum</code> (or <code>make deploy-fork</code> / <code>make deploy-local</code>),
              then set <code>NEXT_PUBLIC_CROWDFUND_{net.key.toUpperCase()}</code> in <code>web/.env.local</code>.
            </p>
          )}
        </div>
      </section>

      <section aria-label="How it works">
        <h2 style={{ fontSize: 26, marginBottom: 16 }}>How it works</h2>
        <div className="grid-2">
          {STEPS.map((s) => (
            <div key={s.n} className="card">
              <div className="check-top" style={{ alignItems: "center" }}>
                <h2>
                  {s.n}. {s.title}
                </h2>
              </div>
              <p className="sub" style={{ marginTop: 8, marginBottom: 0 }}>
                {s.text}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Campaigns" style={{ marginTop: 32 }}>
        <div className="page-head">
          <div>
            <h2 style={{ fontSize: 26, marginBottom: 8 }}>Campaigns</h2>
            <p className="lede" style={{ marginBottom: 0 }}>
              Live from the chain — every <code>CampaignCreated</code> event, plus campaigns you created in this browser.
            </p>
          </div>
          {rows.length > 0 && (
            <div className="score">
              <span className="score-num">{rows.length}</span>
              <span className="fine">
                campaigns · {formatUnits(totalRaised, token.decimals)} {token.symbol} raised
              </span>
            </div>
          )}
        </div>

        {!crowdfundAddress ? (
          <div className="card empty">
            No Crowdfund configured for {net.label}. Set <code>NEXT_PUBLIC_CROWDFUND_{net.key.toUpperCase()}</code> in{" "}
            <code>web/.env.local</code>.
          </div>
        ) : created.isFetching && !created.data ? (
          <div className="card empty" aria-live="polite">
            <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className="fine" style={{ marginTop: 8 }}>
              Scanning campaign events, 1,000 blocks at a time… {progress}%
            </p>
          </div>
        ) : created.error ? (
          <p className="empty card">Couldn&apos;t read campaigns: {(created.error as Error).message}</p>
        ) : rows.length === 0 && !statuses.isLoading ? (
          <div className="card empty">
            No campaigns yet. <Link href="/campaigns/new">Start the first one</Link>.
          </div>
        ) : (
          <div className="card flush">
            {rows.map((r) => (
              <CampaignRow key={r.id} data={r} meta={metaById.get(r.id.toLowerCase())} now={now} />
            ))}
            {statuses.isLoading && <p className="empty">Reading campaign status from the chain…</p>}
          </div>
        )}
      </section>

      <section className="card info" style={{ marginTop: 32 }}>
        <h2>Testnet only — no real money</h2>
        <p className="sub" style={{ marginBottom: 0 }}>
          AevumFund runs on QDay Aevum testnet with test tUSD8. Get test tokens from the QDay Discord faucet (1 tQDAY + 5 tUSD8) or the web
          faucet — see <Link href="/docs#tokens">Docs › Get test tokens</Link>. Never send real assets to a testnet address.
        </p>
      </section>
    </main>
  );
}
