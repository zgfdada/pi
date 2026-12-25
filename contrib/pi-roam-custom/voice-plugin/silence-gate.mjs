// Monotonic silence after the last VAD speech event. Never submits before all detected phrases have settled.
export function makeSilenceGate(now=()=>Date.now(),gap=10000){
 let last=0,talking=false,hasText=false,queue=[],seen=new Set();
 return {
  start(){talking=true;last=now();},
  stop(id){talking=false;last=now();if(!seen.has(id)){seen.add(id);queue.push({id,done:false,text:""});}},
  complete(id,text){
   const item=queue.find(x=>x.id===id);if(!item||item.done)return [];
   item.done=true;item.text=String(text??"").trim();const ready=[];
   while(queue[0]?.done){const entry=queue.shift();if(entry.text){ready.push(entry.text);hasText=true;}}
   return ready;
  },
  delay(){return talking||queue.length||!hasText?null:Math.max(0,last+gap-now());},
  edited(){last=now();},
  reset(){last=0;talking=false;hasText=false;queue=[];seen=new Set();},
  pending(){return queue.length;},
  speaking(){return talking;}
 };
}
