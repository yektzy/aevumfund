"use client";

import { crowdfundAbi } from "@aevum-kit/aevum";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Hex } from "viem";
import { useAccount, useConfig } from "wagmi";
import { simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { useToken } from "@/components/useToken";
import { explain } from "@/lib/errors";
import {
  descriptionHash,
  loadStoredCampaigns,
  newCampaignId,
  parseAmountToUnits,
  saveStoredCampaigns,
  toDatetimeLocal,
  type StoredCampaign,
} from "@/lib/campaign";
import { useNetwork } from "@/lib/network";

const MIN_DEADLINE_MINUTES = 10;

export default function NewCampaignPage() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const crowdfundAddress = net.crowdfund;
  const config = useConfig();
  const router = useRouter();
  const { address, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;
  const token = useToken();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState("");
  const [deadline, setDeadline] = useState(() => toDatetimeLocal(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const minDeadline = toDatetimeLocal(new Date(Date.now() + MIN_DEADLINE_MINUTES * 60 * 1000));

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!address || !crowdfundAddress) return;
    let goalUnits: bigint;
    try {
      goalUnits = parseAmountToUnits(goal);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid goal.");
      return;
    }
    if (!title.trim()) {
      setError("Give the campaign a title so backers know what it is for.");
      return;
    }
    if (!description.trim()) {
      setError("Add a short description so backers know what the funds are for.");
      return;
    }
    const deadlineTs = Math.floor(new Date(deadline).getTime() / 1000);
    if (Number.isNaN(deadlineTs)) {
      setError("That deadline isn't valid.");
      return;
    }
    if (deadlineTs < Math.floor(Date.now() / 1000) + MIN_DEADLINE_MINUTES * 60) {
      setError(`The deadline must be at least ${MIN_DEADLINE_MINUTES} minutes in the future.`);
      return;
    }
    setBusy(true);
    try {
      const id = newCampaignId();
      const { request } = await simulateContract(config, {
        account: address,
        address: crowdfundAddress,
        abi: crowdfundAbi,
        functionName: "createCampaign",
        args: [id, goalUnits, BigInt(deadlineTs), descriptionHash(description.trim())],
        chainId: appChain.id,
      });
      const hash = await writeContract(config, request);
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The transaction reverted on chain. No campaign was created.");
      const entry: StoredCampaign = {
        id,
        title: title.trim(),
        description: description.trim(),
        goal: goal.trim(),
        deadline: deadlineTs,
        createdAt: Math.floor(Date.now() / 1000),
      };
      saveStoredCampaigns([entry, ...loadStoredCampaigns()]);
      router.push(`/campaign/${id}`);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  const cta = !isConnected
    ? "Connect a wallet to create a campaign"
    : !onChain
      ? "Switch network to create a campaign"
      : !crowdfundAddress
        ? "Deploy Crowdfund first"
        : busy
          ? "Check your wallet…"
          : "Create campaign";

  return (
    <main className="shell">
      <div className="page-head">
        <div>
          <p className="eyebrow">AevumFund · New campaign</p>
          <h1>Start a campaign</h1>
          <p className="lede">
            Set a goal in {token.symbol} and a deadline. Your wallet writes the campaign to Crowdfund, and you get a link to share with
            backers. The goal and deadline are fixed on-chain — nobody can change them later.
          </p>
        </div>
      </div>

      {!crowdfundAddress ? (
        <div className="card empty">
          No Crowdfund configured for {net.label}. Set <code>NEXT_PUBLIC_CROWDFUND_{net.key.toUpperCase()}</code> in{" "}
          <code>web/.env.local</code>.
        </div>
      ) : (
        <section className="card stack" aria-label="Create campaign" style={{ maxWidth: 640 }}>
          <form onSubmit={onCreate} className="stack">
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontWeight: 600 }}>Title</span>
              <input
                className="field"
                placeholder="e.g. Open-source game jam prize pool"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={busy}
                maxLength={120}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontWeight: 600 }}>Description</span>
              <textarea
                className="field"
                placeholder="What is this for? What happens with the funds?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={busy}
                maxLength={1000}
                rows={4}
                style={{ resize: "vertical" }}
              />
              <span className="fine">Shown to backers. Only its hash is stored on-chain.</span>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontWeight: 600 }}>Goal ({token.symbol})</span>
              <input
                className="field"
                inputMode="decimal"
                placeholder="50.00"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                disabled={busy}
              />
              <span className="fine">The campaign is funded when the raised amount reaches this goal by the deadline.</span>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontWeight: 600 }}>Deadline</span>
              <input
                className="field"
                type="datetime-local"
                value={deadline}
                min={minDeadline}
                onChange={(e) => setDeadline(e.target.value)}
                disabled={busy}
              />
              <span className="fine">
                After this, the creator can claim the funds if the goal was reached — otherwise every backer can refund. At least{" "}
                {MIN_DEADLINE_MINUTES} minutes from now.
              </span>
            </label>
            {error && (
              <div className="notice bad" role="alert">
                <strong>Couldn&apos;t create the campaign</strong>
                <span>{error}</span>
              </div>
            )}
            <button type="submit" className="btn big block" disabled={busy || !onChain || !crowdfundAddress}>
              {cta}
            </button>
          </form>
          <p className="fine">
            The campaign id is 32 random bytes, hashed — unguessable, so nobody can front-run your campaign id. See the{" "}
            <Link href="/docs">Docs</Link> for how claim and refund work.
          </p>
        </section>
      )}
    </main>
  );
}
