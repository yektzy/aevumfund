"use client";

import { crowdfundAbi, erc20Abi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import type { Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { useNetwork } from "@/lib/network";

/**
 * The payment token. Read from Crowdfund.token() when a Crowdfund is configured (works for the
 * local MockUSD8 too); otherwise tUSD8 on Aevum.
 */
export function useToken() {
  const { net } = useNetwork();
  const appChain = net.chain;
  const crowdfundAddress = net.crowdfund;
  const fromCrowdfund = useReadContract({
    address: crowdfundAddress,
    abi: crowdfundAbi,
    functionName: "token",
    chainId: appChain.id,
    query: { enabled: Boolean(crowdfundAddress) },
  });
  const address: Address | undefined = fromCrowdfund.data ?? (net.key === "local" ? undefined : TUSD8_ADDRESS);
  const meta = useReadContracts({
    contracts: address
      ? [
          { address, abi: erc20Abi, functionName: "decimals", chainId: appChain.id },
          { address, abi: erc20Abi, functionName: "symbol", chainId: appChain.id },
        ]
      : [],
    query: { enabled: Boolean(address) },
  });
  const decimals = (meta.data?.[0]?.result as number | undefined) ?? 6;
  const symbol = (meta.data?.[1]?.result as string | undefined) ?? "tUSD8";
  return { address, decimals, symbol, isLoading: fromCrowdfund.isLoading || meta.isLoading };
}
