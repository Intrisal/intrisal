"use client";
import { useState } from "react";

const icons = [
  ["Info", "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 1 0 0 13 M8 7v4 M8 4.6v.1"],
  ["Open details", "M4 12 12 4 M5 4h7v7"],
  ["Shield check", "M8 1.5 14 4v3q0 5-6 7.5Q2 12 2 7V4Z M5 8l2 2 4-4"],
  ["Gauge", "M2 12a6.5 6.5 0 1 1 12 0 M8 10l3-4 M7 10a1 1 0 1 0 2 0 1 1 0 1 0-2 0"],
  ["More", "M3 8h.1 M8 8h.1 M13 8h.1"],
];
export default function Icons() {
  const [pick,setPick]=useState("");
  return <main style={{maxWidth:420,margin:"8vh auto",padding:20}}>
    <h1>Risk Outlook</h1>
    {icons.map(([name,path],i)=><button key={name} aria-pressed={pick===name} onClick={()=>setPick(name)}
      style={{display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",padding:18,background:"var(--panel)",color:"inherit",font:"inherit",borderRadius:16,border:pick===name?"1px solid #438aff":"1px solid var(--line)",marginTop:12,cursor:"pointer"}}>
      <span>{i+1}. {name}</span>
      <strong style={{display:"flex",alignItems:"center",gap:9,color:"var(--stock-green)"}}>Low Risk
        <span style={{display:"grid",placeItems:"center",background:"var(--panel-2)",color:"var(--ink-2)",width:32,height:32,borderRadius:"50%"}}>
          <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={i===4?2.6:1.6} strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
        </span>
      </strong>
    </button>)}
  </main>;
}
