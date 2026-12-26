import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useSessionAgent } from "@earendil-works/pi-roam/v1/web/sessions";
import { useRef, useState } from "react";
import { MAX_BUDGET, ECONOMY_BUDGET, isLongPricedModel, budgetChoicesFor, budgetPolicyFor, budgetTarget, changeBudget, readBudget, budgetPriceTiers, type ContextBudget, type ShownContextBudget, type PriceCost, type PriceTier } from "./context-budget.ts";

export function tokens(n: number) {
  return n>=1_000_000 ? `${Number((n/1_000_000).toFixed(4))}M` : `${Number((n/1000).toFixed(1))}K`;
}
export function budgetLabel(budget: ShownContextBudget, size: number, key?:string) {
  return budget===MAX_BUDGET?`模型最大（${tokens(size)}）`:budget==="custom"?"自定义":budget===ECONOMY_BUDGET&&isLongPricedModel(key,size)?"272K 经济":tokens(budget);
}
export function priceTooltip(cost:PriceCost|undefined,tiers:readonly PriceTier[]) {
  if(!cost||!tiers.length)return "";
  const rates=[["input","输入"],["cacheRead","缓存读取"],["cacheWrite","缓存写入"],["output","输出"]] as const;
  const describe=(tier:PriceTier)=>`实际输入超过${tokens(tier.inputTokensAbove)}（${tier.inputTokensAbove.toLocaleString("zh-CN")} Token）才进入该计费档：${rates.map(([key,label])=>cost[key]>0?`${label}${Number((tier[key]/cost[key]).toFixed(3))}倍`:tier[key]===0?`${label}0`:`${label}由0升至${tier[key]}美元/百万Token`).join("、")}。`;
  return tiers.map(describe).join("")+"选择档位本身不收费。";
}
export function LongPriceBadge({title,actual=false}: {title:string;actual?:boolean}) {
  return <span data-long-price-badge={actual?"context":"budget"} title={title} style={{display:"inline-block",borderRadius:3,padding:"1px 3px",background:"#fff0d6",color:"#90400a",fontWeight:600,fontSize:"0.86em",whiteSpace:"nowrap"}}>{actual?"上下文已过加价分界":"长上下文加价"}</span>;
}
export function useContextBudget({session, conversation, choice, size, busy, priceCost}: {
  session: SessionId;
  conversation: ConversationKey;
  choice: ModelChoice | null | undefined;
  size: number | null | undefined;
  busy: boolean;
  priceCost?: PriceCost;
}) {
  const hold = useSessionAgent(session, ["settings"] as const);
  const agent = hold.kind === "ready" ? hold.held : undefined;
  const saved = agent?.data.settings.rows.find(row => row.conversation === conversation)?.compaction;
  const configure = agent?.can.configure;
  const key = choice ? `${choice.provider}/${choice.model}` : undefined;
  const selected = key ? readBudget(saved, key, size) : MAX_BUDGET;
  const choices = budgetChoicesFor(key,size);
  const { overlap } = useAction(configure);
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{key?:string;text:string}>();
  const disabled = !key || size == null || !configure || busy || pending || !choices.length;
  async function choose(next: ContextBudget) {
    if (disabled || pendingRef.current || !key || size == null || !configure || selected === next) return;
    pendingRef.current = true;
    setPending(true);
    setStatus(undefined);
    try {
      const compaction = changeBudget(saved, key, size, next);
      const result = await overlap(ctx => configure.setCompaction({conversation, compaction}, ctx));
      setStatus({key,text:result.kind==="done"?"已保存；后续模型请求使用该策略。":`设置失败：${result.error}`});
    } catch (error) {
      setStatus({key,text:`设置失败：${String(error)}`});
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }
  return {key,size,choices,selected,disabled,busy,pending,status:status?.key===key?status?.text:undefined,choose,priceCost};
}

export function ContextBudgetPicker({budget}: {budget: ReturnType<typeof useContextBudget>}) {
  const {key,size,choices,selected,disabled,busy,pending,status,choose,priceCost}=budget;
  if (size == null || !choices.length) return null;
  const priced=isLongPricedModel(key,size);
  const policy=selected==="custom"?undefined:budgetPolicyFor(key,size,selected);
  const target=policy?budgetTarget(size,policy):undefined;
  return (
    <section aria-label="上下文预算设置" data-context-budget-picker="" style={{borderTop:"1px solid var(--semantic-color-border-default,#8885)",marginTop:8,paddingTop:8,maxWidth:300}}>
      <strong>上下文预算</strong>
      <div role="group" aria-label="提前压缩档位" style={{display:"flex",flexWrap:"wrap",gap:6,marginBlock:8}}>
        {choices.map(option => {
          const label=budgetLabel(option,size,key);
          const picked=option===selected;
          const tiers=budgetPriceTiers(priceCost,size,option);
          const warning=priceTooltip(priceCost,tiers);
          const optionPolicy=budgetPolicyFor(key,size,option);
          const threshold=optionPolicy?budgetTarget(size,optionPolicy):undefined;
          return <button key={option} type="button" aria-pressed={picked} disabled={disabled||picked} data-context-budget={option}
            title={(threshold===undefined?"恢复继承的自动压缩策略；不改变模型窗口":`名义档位 ${label}，压缩目标约 ${tokens(threshold)}；非输入硬上限`)+`。模型总窗口：${size.toLocaleString("zh-CN")} Token。`+warning}
            style={{padding:"5px 8px",borderRadius:5,font:"inherit",cursor:disabled||picked?"default":"pointer",border:picked?"1px solid currentColor":"1px solid var(--semantic-color-border-default,#8885)",color:"inherit",background:picked?"var(--semantic-color-background-fill-ghost-neutral-active,#8883)":"transparent",fontWeight:picked?600:400,opacity:disabled&&!picked?0.6:1}}
            onClick={()=>void choose(option)}>{picked?"✓ ":""}{label}{warning?<> <LongPriceBadge title={warning}/></>:null}</button>;
        })}
      </div>
      <div style={{fontSize:"0.9em",lineHeight:1.45}}>
        {target!==undefined?`当前压缩目标约 ${tokens(target)}。`:selected==="custom"?"当前使用自定义压缩策略。":"当前继承默认压缩策略。"}
        模型真实总窗口为 {tokens(size)}。{priced?"最大输入约922K；272K默认经济档约222.8K提前压缩。":""} 压缩并非硬上限，旧聊天保留；摘要可能产生模型费用。
        {priceCost?.tiers?.length?" 长价按实际输入跨越该模型费率分界计算，选档本身不收费。":""}
      </div>
      <div role="status" style={{fontSize:"0.9em",marginTop:4}}>{pending?"正在保存…":busy?"当前会话运行中，结束后可修改。":status}</div>
    </section>
  );
}
