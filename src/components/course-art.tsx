// Arte vetorial original, responsiva e independente de serviços externos.
export function CourseArt({title,wide=false}:{title:string;wide?:boolean}){
 const norm=title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const code=norm.match(/\bnr[\s-]*0?(\d+)\b/)?.[1];
 const kind=code==="23"||/incendio|bombeiro/.test(norm)?"fire":code==="35"||/altura/.test(norm)?"height":code==="18"||/construcao/.test(norm)?"build":"shield";
 const palette=kind==="fire"?["#fdba74","#9a3412"]:kind==="height"?["#fbbf24","#854d0e"]:kind==="build"?["#fb923c","#78350f"]:["#f97316","#7c2d12"];
 return <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[#101114]">
 <svg viewBox={wide?"0 0 900 480":"0 0 360 480"} preserveAspectRatio="xMidYMid slice" className="size-full">
 <defs><linearGradient id={`art-${kind}`} x2="1" y2="1"><stop stopColor="#09090b"/><stop offset=".65" stopColor={palette[1]}/><stop offset="1" stopColor="#171717"/></linearGradient></defs>
 <rect width="900" height="480" fill={`url(#art-${kind})`}/>
 <g fill="none" stroke={palette[0]} opacity=".25"><path d="M0 340 360 0M30 480 510 0M170 480 650 0M310 480 790 0" strokeWidth="2"/><circle cx="255" cy="170" r="145"/><circle cx="255" cy="170" r="125"/></g>
 <g transform={wide?"translate(565 25) scale(1.3)":"translate(65 65)"} fill="none" stroke={palette[0]} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
 {kind==="fire"?<path d="M105 220C35 197 42 139 87 93c-4 35 12 44 22 35 20-22 24-51 14-88 65 48 106 105 84 151-15 36-61 49-102 29ZM122 221c-20-18-21-43 13-75 0 24 32 40 21 65"/>:kind==="height"?<><path d="M40 235 105 30l65 205M65 160h80M77 120h56M90 80h29M105 30h103v205"/><circle cx="176" cy="105" r="15"/><path d="m176 120-10 44 28 43m-28-43-25 43m33-78 30 22"/></>:kind==="build"?<><path d="M38 205h190M60 205V85h124v120M85 85V48h75v37M88 119h20m28 0h20m-68 35h20m28 0h20M115 205v-26h16v26"/><path d="M40 85h164"/></>:<><path d="M130 37 218 70v68c0 45-42 85-88 111-46-26-88-66-88-111V70Z"/><path d="m88 139 29 29 57-68"/></>}
 </g><g fill={palette[0]} opacity=".8"><rect x="20" y="20" width="55" height="5"/><rect x="20" y="30" width="25" height="3"/></g></svg>
 </div>;
}
