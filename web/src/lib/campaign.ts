import { formatUnits, keccak256, parseUnits, toHex, type Address, type Hex } from "viem";
import { useEffect, useState } from "react";
import { TUSD8_DECIMALS } from "@aevum-kit/aevum";

/**
 * Campaigns in AevumFund. The chain is authoritative: the creator, goal, raised
 * amount, deadline and claimed state all live in Crowdfund. Anything in
 * localStorage is display only — the pages always re-read the campaign from the
 * chain before showing it as funded or claimed.
 */

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

/** Campaigns created in this browser, for the list on /. */
export const CAMPAIGNS_STORAGE_KEY = "aevumfund:campaigns";

export interface StoredCampaign {
  id: Hex;
  title: string;
  description: string;
  /** Decimal string, e.g. "12.50". */
  goal: string;
  /** Unix seconds. */
  deadline: number;
  /** Unix seconds. */
  createdAt: number;
}

export function loadStoredCampaigns(): StoredCampaign[] {
  try {
    const raw = localStorage.getItem(CAMPAIGNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredCampaign[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredCampaigns(campaigns: StoredCampaign[]): void {
  try {
    localStorage.setItem(CAMPAIGNS_STORAGE_KEY, JSON.stringify(campaigns));
  } catch {
    // Storage can be blocked (private mode, previews). The campaign is still on-chain.
  }
}

/** An unguessable campaign id: 32 random bytes, hashed. Nobody can guess another creator's id. */
export function newCampaignId(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return keccak256(toHex(bytes));
}

/**
 * "12.50" -> 12500000n (tUSD8 has 6 decimals). Rejects zero/negative amounts, more than
 * 6 decimals, and anything that isn't a plain decimal number.
 */
export function parseAmountToUnits(value: string): bigint {
  const v = value.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(v)) {
    throw new Error("Enter an amount like 12.50 (up to 6 decimals).");
  }
  const units = parseUnits(v, TUSD8_DECIMALS);
  if (units <= 0n) throw new Error("The amount must be more than zero.");
  return units;
}

/** 12500000n -> "12.5". */
export function formatAmount(units: bigint, decimals: number = TUSD8_DECIMALS): string {
  return formatUnits(units, decimals);
}

/** Short, human-friendly label for a bytes32 campaign id. */
export function shortCampaignId(campaignId: Hex): string {
  return `#${campaignId.slice(2, 6).toUpperCase()}-${campaignId.slice(-4).toUpperCase()}`;
}

/** Short, human-friendly label for an address or hash. */
export function short(value: string, head = 6, tail = 4): string {
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
}

/** The descriptionHash stored on-chain for a campaign. The description itself never goes on-chain. */
export function descriptionHash(description: string): Hex {
  return keccak256(toHex(description));
}

export function isCampaignId(value: string | null | undefined): value is Hex {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
}

export type CampaignState = "active" | "funded" | "expired-funded" | "expired-unfunded" | "claimed";

export function campaignState(raised: bigint, goal: bigint, deadline: bigint, claimed: boolean, nowSeconds: bigint): CampaignState {
  if (claimed) return "claimed";
  if (nowSeconds > deadline) return raised >= goal ? "expired-funded" : "expired-unfunded";
  return raised >= goal ? "funded" : "active";
}

export const CAMPAIGN_STATE_LABEL: Record<CampaignState, string> = {
  active: "Active",
  funded: "Funded ✓",
  "expired-funded": "Ended · funded",
  "expired-unfunded": "Ended · not funded",
  claimed: "Claimed ✓",
};

/** "3d 4h left", "2h 15m left", "45m left", "30s left", or "Ended". */
export function timeLeftText(deadline: bigint | number, nowMs: number): string {
  const secs = Math.floor(Number(deadline) - nowMs / 1000);
  if (secs <= 0) return "Ended";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  if (m > 0) return `${m}m left`;
  return `${secs}s left`;
}

/** "2026-12-05T18:30" for a datetime-local input, in the browser's local time. */
export function toDatetimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A clock that ticks every `intervalMs` (for countdowns and deadline checks). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
