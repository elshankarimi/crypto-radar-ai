import type { Candle } from "./analysis";

export type TDSequentialMark={time:number;direction:"buy"|"sell";setup?:9;countdown?:13};

export function calculateTDSequential(input:Candle[]):TDSequentialMark[]{
 const rows=[...new Map(input.filter(c=>[c.time,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.close>0&&c.high>=c.low).map(c=>[c.time,c] as const).sort((a,b)=>a[0]-b[0])).values()];
 if(rows.length<13)return [];
 const marks:TDSequentialMark[]=[];
 let buySetup=0,sellSetup=0,buyCountdown=0,sellCountdown=0,buyActive=false,sellActive=false,buyActivationIndex=-1,sellActivationIndex=-1;
 for(let i=4;i<rows.length;i++){
  const current=rows[i],reference=rows[i-4];
  if(current.close<reference.close){
   buySetup++;sellSetup=0;
  }else if(current.close>reference.close){
   sellSetup++;buySetup=0;
  }else{buySetup=0;sellSetup=0;}
  if(buySetup===9){buyActive=true;sellActive=false;buyCountdown=0;sellCountdown=0;buyActivationIndex=i;sellActivationIndex=-1;marks.push({time:current.time,direction:"buy",setup:9});}
  else if(sellSetup===9){sellActive=true;buyActive=false;sellCountdown=0;buyCountdown=0;sellActivationIndex=i;buyActivationIndex=-1;marks.push({time:current.time,direction:"sell",setup:9});}
  if(i<2)continue;
  if(buyActive&&i>buyActivationIndex&&current.close<=rows[i-2].low){
   buyCountdown++;
   if(buyCountdown===13){marks.push({time:current.time,direction:"buy",countdown:13});buyActive=false;}
  }else if(sellActive&&i>sellActivationIndex&&current.close>=rows[i-2].high){
   sellCountdown++;
   if(sellCountdown===13){marks.push({time:current.time,direction:"sell",countdown:13});sellActive=false;}
  }
 }
 return marks;
}
