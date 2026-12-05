"use client";

import { crowdfundAbi, getLogsChunked, txUrl } from "@aevum-kit/aevum";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatUnits, getAbiItem, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { useToken } from "@/components/useToken";
import { short, shortCampaignId } from "@/lib/campaign";
import { useNetwork } from "@/lib/network";

const WINDOWS = [
  { blocks: 1_000n, label: "Last 1k blocks" },
  { blocks: 5_000n, label: "Last 5k blocks" },
  { blocks: 20_000n, label: "Last 20k blocks" },
];

type ActivityItem = {
  kind: "Contributed" | "Claimed" | "Refunded";
  campaignId: `0x${string}`;
  actor: `0x${string}`;
  amount: bigint;
  blockNumber: bigint;
  logIndex: number;
  transactionHash: `0x${string}`;
};

export default function ActivityPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const crowdfundAddress = net.crowdfund;
  const deployBlock = net.deployBlock;
  const hasExplorer = net.hasExplorer;
  const client = usePublicClient({ chainId: appChain.id }) as PublicClient | undefined;
  const { address } = useAccount();
  const token = useToken();
  const [windowSize, setWindowSize] = useState(5_000n);
  const [onlyMine, setOnlyMine] = useState(false);
  const [progress, setProgress] = useState(0);

  const logs = useQuery({
    queryKey: ["crowdfund-activity", appChain.id, crowdfundAddress, windowSize.toString(), onlyMine ? address : null],
    enabled: Boolean(client && crowdfundAddress),
    queryFn: async () => {
      const head = await client!.getBlockNumber();
      let from = head > windowSize ? head - windowSize + 1n : 0n;
      if (deployBlock !== undefined && deployBlock > from) from = deployBlock;
      setProgress(0);
      // Three event types are read in parallel; each reports its own progress, last one wins.
      const tick = (d: bigint, t: bigint) => setProgress(t ? Number((d * 100n) / t) : 100);
      const [contributed, claimed, refunded] = await Promise.all([
        getLogsChunked(client!, {
          address: crowdfundAddress!,
          event: getAbiItem({ abi: crowdfundAbi, name: "Contributed" }),
          args: onlyMine && address ? { backer: address } : undefined,
          fromBlock: from,
          toBlock: head,
          onProgress: tick,
        }),
        getLogsChunked(client!, {
          address: crowdfundAddress!,
          event: getAbiItem({ abi: crowdfundAbi, name: "Claimed" }),
          args: onlyMine && address ? { creator: address } : undefined,
          fromBlock: from,
          toBlock: head,
          onProgress: tick,
        }),
        getLogsChunked(client!, {
          address: crowdfundAddress!,
          event: getAbiItem({ abi: crowdfundAbi, name: "Refunded" }),
          args: onlyMine && address ? { backer: address } : undefined,
          fromBlock: from,
          toBlock: head,
          onProgress: tick,
        }),
      ]);
      const items: ActivityItem[] = [
        ...contributed.map((l) => ({
          kind: "Contributed" as const,
          campaignId: l.args.campaignId!,
          actor: l.args.backer!,
          amount: l.args.amount ?? 0n,
          blockNumber: l.blockNumber ?? 0n,
          logIndex: l.logIndex ?? 0,
          transactionHash: l.transactionHash!,
        })),
        ...claimed.map((l) => ({
          kind: "Claimed" as const,
          campaignId: l.args.campaignId!,
          actor: l.args.creator!,
          amount: l.args.amount ?? 0n,
          blockNumber: l.blockNumber ?? 0n,
          logIndex: l.logIndex ?? 0,
          transactionHash: l.transactionHash!,
        })),
        ...refunded.map((l) => ({
          kind: "Refunded" as const,
          campaignId: l.args.campaignId!,
          actor: l.args.backer!,
          amount: l.args.amount ?? 0n,
          blockNumber: l.blockNumber ?? 0n,
          logIndex: l.logIndex ?? 0,
          transactionHash: l.transactionHash!,
        })),
      ];
      items.sort((a, b) => (a.blockNumber === b.blockNumber ? b.logIndex - a.logIndex : Number(b.blockNumber - a.blockNumber)));
      return { from, head, items };
    },
  });

  const total = useMemo(
    () => logs.data?.items.filter((i) => i.kind === "Contributed").reduce((sum, l) => sum + l.amount, 0n) ?? 0n,
    [logs.data],
  );

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">AevumFund · reading events</p>
          <h1>Campaign activity</h1>
          <p className="lede">
            Every <code>Contributed</code>, <code>Claimed</code> and <code>Refunded</code> event from your Crowdfund. Aevum serves at most
            1,000 blocks per <code>eth_getLogs</code> call, so the kit reads in chunks.
          </p>
        </div>
        {logs.data && (
          <div className="score">
            <span className="score-num">{logs.data.items.length}</span>
            <span className="fine">
              events · {formatUnits(total, token.decimals)} {token.symbol} contributed
            </span>
          </div>
        )}
      </div>

      {!crowdfundAddress ? (
        <div className="card empty">
          No Crowdfund configured for {net.label}. Set <code>NEXT_PUBLIC_CROWDFUND_{net.key.toUpperCase()}</code> in <code>web/.env.local</code>.
        </div>
      ) : (
        <section className="card flush">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", padding: "16px 20px", borderBottom: "1px solid var(--line)" }}>
            {WINDOWS.map((w) => (
              <button
                key={w.label}
                type="button"
                className={`btn small ${windowSize === w.blocks ? "" : "secondary"}`}
                aria-pressed={windowSize === w.blocks}
                onClick={() => setWindowSize(w.blocks)}
              >
                {w.label}
              </button>
            ))}
            <label style={{ display: "inline-flex", gap: 8, alignItems: "center", marginLeft: "auto", fontSize: 14, color: "var(--text-muted)" }}>
              <input type="checkbox" checked={onlyMine} disabled={!address} onChange={(e) => setOnlyMine(e.target.checked)} />
              Only mine
            </label>
          </div>

          {logs.isFetching && (
            <div style={{ padding: "16px 20px" }} aria-live="polite">
              <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="fine" style={{ marginTop: 8 }}>
                Scanning {windowSize.toLocaleString("en-US")} blocks, 1,000 at a time… {progress}%
              </p>
            </div>
          )}

          {logs.error && <p className="empty">Couldn&apos;t read events: {(logs.error as Error).message}</p>}

          {logs.data && logs.data.items.length === 0 && !logs.isFetching && (
            <p className="empty">
              No activity in blocks {logs.data.from.toString()}–{logs.data.head.toString()}. <Link href="/campaigns/new">Start a campaign</Link>{" "}
              and back it.
            </p>
          )}

          {logs.data && logs.data.items.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Campaign</th>
                    <th>Backer / Creator</th>
                    <th className="right">Amount</th>
                    <th className="right">Block</th>
                    <th>Links</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.items.map((l) => (
                    <tr key={`${l.transactionHash}-${l.logIndex}`}>
                      <td>
                        <span className={`status-pill ${l.kind === "Contributed" ? "good" : "warn"}`}>{l.kind}</span>
                      </td>
                      <td className="mono">
                        <Link href={`/campaign/${l.campaignId}`}>{shortCampaignId(l.campaignId)}</Link>
                      </td>
                      <td className="mono">{short(l.actor)}</td>
                      <td className="right num">
                        {formatUnits(l.amount, token.decimals)} {token.symbol}
                      </td>
                      <td className="right num">{l.blockNumber.toString()}</td>
                      <td style={{ display: "flex", gap: 14 }}>
                        {hasExplorer && (
                          <a href={txUrl(l.transactionHash)} target="_blank" rel="noreferrer">
                            Tx
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
