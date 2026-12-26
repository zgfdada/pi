// Context-budget presets are local compaction targets, not provider window overrides.
export const MAX_BUDGET = "max" as const;
export const ECONOMY_BUDGET = 272_000 as const;
export type ContextBudget = number | typeof MAX_BUDGET;
export type ShownContextBudget = ContextBudget | "custom";

export type BudgetPolicy = {enabled?:boolean; reserveTokens?:number; keepRecentTokens?:number; backgroundTokens?:number};
export type BudgetSettings = BudgetPolicy & {modelOverrides?:Record<string,BudgetPolicy>};
const PRESETS = [128_000,272_000,512_000,1_000_000] as const;
export const LONG_MODELS = [
  "gpt-5.4","gpt-5.4-pro","gpt-5.5","gpt-5.5-pro","gpt-5.6-luna","gpt-5.6-sol","gpt-5.6-terra",
  "gpt-6-astra","gpt-6-luna","gpt-6-sol","gpt-6.1-sol","gpt-6.1-terra",
  "gpt-6.2-astra","gpt-6.2-sol","gpt-6.3-astra",
] as const;
export const LONG_WINDOW = 1_050_000;
export const LONG_INPUT_LIMIT = 922_000;
export const LONG_ECONOMY_TARGET = 222_848;
export const LONG_BACKGROUND_MARGIN = 32_768;
export const LONG_PROVIDER_ID = "__HERMES_PROVIDER_UUID__";
const LONG_KEYS = new Set<string>(LONG_MODELS.map(id=>LONG_PROVIDER_ID+"/"+id));
export function isLongPricedModel(key: string|undefined, window: unknown): boolean {
  return window === LONG_WINDOW && key!==undefined && LONG_KEYS.has(key);
}
function knownWindow(window: unknown): window is number {
  return typeof window === "number" && Number.isSafeInteger(window) && window > 0;
}
export function budgetChoices(window: unknown): readonly ContextBudget[] {
  return knownWindow(window) ? [...PRESETS.filter(budget=>budget<window), MAX_BUDGET] : [];
}
export function budgetChoicesFor(key:string|undefined, window: unknown): readonly ContextBudget[] {
  return budgetChoices(window);
}
export function budgetPolicy(window:number,budget:number): Required<BudgetPolicy> {
  if (!budgetChoices(window).includes(budget)) throw new RangeError("Unsupported context budget");
  const reserveTokens=Math.max(1,Math.min(16_384,Math.floor(window/8)));
  const blocking=window-reserveTokens;
  const target=Math.min(budget,blocking);
  return {enabled:true,reserveTokens,keepRecentTokens:Math.min(20_000,Math.max(4_000,Math.floor(target/4))),backgroundTokens:blocking-target};
}
/** Long priced models reserve output headroom; 1M preset retains background margin, max uses blocking threshold. */
export function longPolicy(budget:ContextBudget): Required<BudgetPolicy> {
  if (!budgetChoicesFor(LONG_PROVIDER_ID+"/gpt-6-luna",LONG_WINDOW).includes(budget)) throw new RangeError("Unsupported long context budget");
  const target=budget===ECONOMY_BUDGET?LONG_ECONOMY_TARGET:budget===MAX_BUDGET?LONG_INPUT_LIMIT:Math.min(budget,LONG_INPUT_LIMIT-LONG_BACKGROUND_MARGIN);
  return {enabled:true,reserveTokens:LONG_WINDOW-LONG_INPUT_LIMIT,keepRecentTokens:Math.min(20_000,Math.max(4_000,Math.floor(target/4))),backgroundTokens:LONG_INPUT_LIMIT-target};
}
export function longDefaultSettings(keys: readonly string[]): BudgetSettings {
  return {modelOverrides:Object.fromEntries(keys.map(key=>[key,longPolicy(ECONOMY_BUDGET)]))};
}
export function budgetPolicyFor(key: string|undefined, window:number,budget:ContextBudget): Required<BudgetPolicy>|undefined {
  return isLongPricedModel(key,window)?longPolicy(budget):typeof budget==="number"?budgetPolicy(window,budget):undefined;
}
export function budgetTarget(window:number,policy:Required<BudgetPolicy>):number {
  return window-policy.reserveTokens-policy.backgroundTokens;
}
function samePolicy(left:BudgetPolicy,right:Required<BudgetPolicy>):boolean {
  return left.enabled===right.enabled&&left.reserveTokens===right.reserveTokens&&left.keepRecentTokens===right.keepRecentTokens&&left.backgroundTokens===right.backgroundTokens;
}
export function readBudget(settings:BudgetSettings|null|undefined,key:string,window:unknown):ShownContextBudget {
  const saved=settings?.modelOverrides?.[key];
  if(saved===undefined)return isLongPricedModel(key,window)?ECONOMY_BUDGET:MAX_BUDGET;
  if(!knownWindow(window))return "custom";
  for(const budget of budgetChoicesFor(key,window)){
    const policy=budgetPolicyFor(key,window,budget);
    if(policy&&samePolicy(saved,policy))return budget;
  }
  return "custom";
}
/** Only the selected model's policy changes; economy clears the explicit override to the run default. */
export function changeBudget(settings:BudgetSettings|null|undefined,key:string,window:number,budget:ContextBudget):BudgetSettings|null {
  if(!key||!budgetChoicesFor(key,window).includes(budget))throw new RangeError("Unsupported context budget");
  const {modelOverrides,...common}=settings??{};
  const models={...modelOverrides};
  const policy=budgetPolicyFor(key,window,budget);
  if((isLongPricedModel(key,window)&&budget===ECONOMY_BUDGET)||policy===undefined)delete models[key];
  else models[key]=policy;
  const next={...common,...(Object.keys(models).length?{modelOverrides:models}:{})};
  return Object.keys(next).length?next:null;
}

export type PriceRates = {input:number;output:number;cacheRead:number;cacheWrite:number};
export type PriceTier = PriceRates & {inputTokensAbove:number};
export type PriceCost = PriceRates & {tiers?:readonly PriceTier[]};
/** Only price tiers with increased rates are warnings; the pricing model's threshold is authoritative. */
export function crossedPriceTiers(cost:PriceCost|undefined, tokens:number|undefined):readonly PriceTier[] {
  if(!cost || tokens===undefined)return [];
  return (cost.tiers??[]).filter(tier=>Number.isFinite(tier.inputTokensAbove)&&tier.inputTokensAbove>0&&tokens>tier.inputTokensAbove&&
    (["input","output","cacheRead","cacheWrite"] as const).some(key=>tier[key]>cost[key]))
    .sort((a,b)=>a.inputTokensAbove-b.inputTokensAbove);
}
export function budgetPriceTiers(cost:PriceCost|undefined,window:unknown,budget:ShownContextBudget):readonly PriceTier[] {
  return crossedPriceTiers(cost,budget===MAX_BUDGET&&knownWindow(window)?window:typeof budget==="number"?budget:undefined);
}
export function hasLongPriceRisk(cost:PriceCost|undefined,window:unknown,budget:ShownContextBudget):boolean {
  return budgetPriceTiers(cost,window,budget).length>0;
}
/** Nominal selected budget for the meter; actual compaction threshold is presented separately. */
export function budgetDisplaySize(window: number | null | undefined, budget: ShownContextBudget): number | null | undefined {
  return knownWindow(window) && typeof budget === "number" ? Math.min(window,budget) : window;
}
