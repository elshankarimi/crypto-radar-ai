import type { Candle } from "./analysis";

export type TDSequentialMark={time:number;direction:"buy"|"sell";setup?:9;countdown?:13};

/**
 * Conservative TD Sequential:
 * - setup compares closes four bars apart;
 * - TD9 is emitted only after DeMark-style setup perfection;
 * - countdown bars are non-consecutive and use the two-bars-back price test;
 * - TD13 additionally must satisfy the close-vs-countdown-8 qualification.
 * Input is expected to contain closed, normalized candles only.
 */
export function calculateTDSequential(input:Candle[]):TDSequentialMark[]{
 const rows=[...new Map(input
  .filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.time>0&&c.close>0&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high)&&c.volume>=0)
  .map(c=>[c.time,c] as const)
 ).values()].sort((a,b)=>a.time-b.time);
 if(rows.length<13)return [];
 const marks:TDSequentialMark[]=[];
 let buySetup=0,sellSetup=0;
 let buySetupPending=-1,sellSetupPending=-1;
 let buyActive=false,sellActive=false;
 let buyCountdown=0,sellCountdown=0;
 let buyCount8Close=NaN,sellCount8Close=NaN;
 let buyActivationIndex=-1,sellActivationIndex=-1;
 for(let i=4;i<rows.length;i++){
  const current=rows[i],reference=rows[i-4];
  if(current.close<reference.close){buySetup++;sellSetup=0;sellSetupPending=-1;}
  else if(current.close>reference.close){sellSetup++;buySetup=0;buySetupPending=-1;}
  else{buySetup=0;sellSetup=0;buySetupPending=-1;sellSetupPending=-1;}

  if(buySetup===9)buySetupPending=i;
  if(sellSetup===9)sellSetupPending=i;

  // A setup is qualified only when bar 8 or 9 exceeds both bar 6 and 7 extremes.
  if(buySetupPending>=0&&!buyActive){
   const a=rows[buySetupPending-3],b=rows[buySetupPending-2],bar8=rows[buySetupPending-1],bar9=rows[buySetupPending];
   if(bar8.low<=Math.min(a.low,b.low)||bar9.low<=Math.min(a.low,b.low)){
    buyActive=true;sellActive=false;buyCountdown=0;sellCountdown=0;
    buyActivationIndex=buySetupPending;sellActivationIndex=-1;buyCount8Close=NaN;
    marks.push({time:bar9.time,direction:"buy",setup:9});buySetupPending=-1;
   }else if(i-buySetupPending>4)buySetupPending=-1;
  }
  if(sellSetupPending>=0&&!sellActive){
   const a=rows[sellSetupPending-3],b=rows[sellSetupPending-2],bar8=rows[sellSetupPending-1],bar9=rows[sellSetupPending];
   if(bar8.high>=Math.max(a.high,b.high)||bar9.high>=Math.max(a.high,b.high)){
    sellActive=true;buyActive=false;sellCountdown=0;buyCountdown=0;
    sellActivationIndex=sellSetupPending;buyActivationIndex=-1;sellCount8Close=NaN;
    marks.push({time:bar9.time,direction:"sell",setup:9});sellSetupPending=-1;
   }else if(i-sellSetupPending>4)sellSetupPending=-1;
  }

  if(i<2)continue;
  if(buyActive&&i>buyActivationIndex){
   if(buyCountdown<13&&current.close<=rows[i-2].low){buyCountdown++;if(buyCountdown===8)buyCount8Close=current.close;}
   // Once countdown 13 is reached, defer the signal until its close qualifier is met.
   if(buyCountdown===13&&Number.isFinite(buyCount8Close)&&current.close<=buyCount8Close){marks.push({time:current.time,direction:"buy",countdown:13});buyActive=false;}
  }
  if(sellActive&&i>sellActivationIndex){
   if(sellCountdown<13&&current.close>=rows[i-2].high){sellCountdown++;if(sellCountdown===8)sellCount8Close=current.close;}
   // Keep the 13-count pending until its close qualifier is satisfied.
   if(sellCountdown===13&&Number.isFinite(sellCount8Close)&&current.close>=sellCount8Close){marks.push({time:current.time,direction:"sell",countdown:13});sellActive=false;}
  }
 }
 return marks;
}
