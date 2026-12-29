export const PUBLIC_MARKET_TEXT_HOSTS = ["farside.co.uk", "charts.explore21.com"] as const;

function parseFarsideNumber(raw:string):number|null{
 const text=raw.replace(/<[^>]*>/g,"").replace(/&nbsp;|&#160;/gi," ").replace(/,/g,"").trim();
 if(!text||/^[-—–n/a]+$/i.test(text))return null;
 const negative=/^\\(.*\\)$/.test(text),number=Number(text.replace(/[()$]/g,"").trim());
 return Number.isFinite(number)?(negative?-number:number):null;
}

export function parseFarsideLatestFlow(html:string):{date:string;timestamp:number;flow:number}|null{
 const rows=[...html.matchAll(/<tr\\b[^>]*>([\\s\\S]*?)<\\/tr>/gi)].map(match=>[...match[1].matchAll(/<t[dh]\\b[^>]*>([\\s\\S]*?)<\\/t[dh]>/gi)].map(cell=>cell[1].replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&#(\\d+);/g,(_m,n)=>String.fromCharCode(Number(n))).replace(/\\s+/g," ").trim()));
 const headerIndex=rows.findIndex(row=>row.some(cell=>/^total$/i.test(cell)));
 if(headerIndex<0)return null;
 const header=rows[headerIndex],dateIndex=Math.max(0,header.findIndex(cell=>/^date$/i.test(cell))),totalIndex=header.findIndex(cell=>/^total$/i.test(cell));
 if(totalIndex<=dateIndex)return null;
 const candidates=rows.slice(headerIndex+1).flatMap(row=>{
  const date=row[dateIndex]||"",timestamp=Date.parse(date),flow=parseFarsideNumber(row[totalIndex]||"");
  // Farside may publish a pending session with all fund cells as "-" and a placeholder Total of 0.0.
  // Such a row is not a reported zero-flow session and must not supersede the latest completed day.
  const hasFundObservation=row.slice(dateIndex+1,totalIndex).some(cell=>parseFarsideNumber(cell)!==null);
  return Number.isFinite(timestamp)&&flow!==null&&hasFundObservation?[{date,timestamp,flow}]:[];
 }).sort((a,b)=>b.timestamp-a.timestamp);
 return candidates[0]||null;
}

export function parseExplore21BitcoinHolderCsv(csv:string,now=Date.now()):{latest:{timestamp:number;share:number};previous:{timestamp:number;share:number}}{
 const lines=csv.replace(/^\\uFEFF/,"").trim().split(/\\r?\\n/);
 if(lines.length<3)throw new Error("Explore21 HODL Waves history is incomplete");
 const headers=lines[0].split(",").map(value=>value.trim()),dateIndex=headers.indexOf("date");
 const cohorts=["age_6m_12m_pct","age_1y_2y_pct","age_2y_3y_pct","age_3y_5y_pct","age_5y_7y_pct","age_7y_10y_pct","age_gt_10y_pct"].map(name=>headers.indexOf(name));
 if(dateIndex<0||cohorts.some(index=>index<0))throw new Error("Explore21 HODL Waves schema is unsupported");
 const rows=lines.slice(1).map(line=>line.split(",")).flatMap(row=>{
  const timestamp=Date.parse(String(row[dateIndex]||"")+"T00:00:00Z"),values=cohorts.map(index=>Number(row[index]));
  if(!Number.isFinite(timestamp)||values.some(value=>!Number.isFinite(value)||value<0))return [];
  const share=values.reduce((sum,value)=>sum+value,0);
  return share>0&&share<=100.5?[{timestamp,share}]:[];
 }).sort((a,b)=>a.timestamp-b.timestamp);
 if(rows.length<2)throw new Error("Explore21 HODL Waves has fewer than two valid daily observations");
 const latest=rows[rows.length-1],previous=rows[rows.length-2];
 if(now-latest.timestamp>48*3600_000||latest.timestamp>now+24*3600_000)throw new Error("Explore21 HODL Waves data is stale");
 return {latest,previous};
}
