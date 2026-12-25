export const LONG_PROVIDER_ID = "__HERMES_PROVIDER_UUID__";
// Only enable alongside the verified Hermes 1,050,000 total-window model metadata.
export const LONG_MODEL_IDS=[
  "gpt-5.4","gpt-5.4-pro","gpt-5.5","gpt-5.5-pro","gpt-5.6-luna","gpt-5.6-sol","gpt-5.6-terra",
  "gpt-6-astra","gpt-6-luna","gpt-6-sol","gpt-6.1-sol","gpt-6.1-terra",
  "gpt-6.2-astra","gpt-6.2-sol","gpt-6.3-astra",
] as const;
export const ECONOMY_POLICY={enabled:true,reserveTokens:128000,keepRecentTokens:20000,backgroundTokens:699152};
