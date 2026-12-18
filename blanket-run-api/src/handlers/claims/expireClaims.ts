import {
  type ExpireClaimsSummary,
  expireOverdueClaims,
} from "../../repositories/claimRepository";

export const handler = async (): Promise<ExpireClaimsSummary> => {
  const summary = await expireOverdueClaims();
  console.log("ExpireClaimsFunction completed:", JSON.stringify(summary));
  return summary;
};
