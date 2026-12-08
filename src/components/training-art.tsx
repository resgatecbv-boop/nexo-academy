import { useId } from "react";

export function TrainingArt({title="",className=""}:{title?:string;className?:string}) {
 const id=useId();
 const key=title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const kind=/nr\s*[- ]?0?6\b|equipamento de protecao|\bepi\b/.test(key)?"epi":/nr\s*[- ]?18\b|construcao/.test(key)?"construction":/nr\s*[- ]?23\b|incendio|bombeiro/.test(key)?"fire":/nr\s*[- ]?35\b|altura/.test(key)?"height":"general";
 return <svg aria-hidden="true" viewBox="0 0 320 426" preserveAspectRatio="xMidYMid slice" className={className} xmlns="http://www.w3.org/2000/svg">
 <defs><linearGradient id={id+"a"} x2="1" y2="1"><stop stopColor="#080b10"/><stop offset="1" stopColor="#252932"/></linearGradient><radialGradient id={id+"b"}><stop stopColor="#f97316" stopOpacity=".65"/><stop offset="1" stopColor="#f97316" stopOpacity="0"/></radialGradient><pattern id={id+"p"} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 24L24 0" stroke="#fff" strokeOpacity=".05"/></pattern></defs>
 <rect width="320" height="426" fill={"url(#"+id+"a)"}/><circle cx="214" cy="150" r="190" fill={"url(#"+id+"b)"}/><rect width="320" height="426" fill={"url(#"+id+"p)"}/>
 <path d="M0 0h320L0 115z" fill="#f97316" opacity=".10"/><circle cx="160" cy="170" r="106" fill="none" stroke="#ffae65" strokeOpacity=".25" strokeWidth="2"/><circle cx="160" cy="170" r="92" fill="none" stroke="#ffae65" strokeOpacity=".18" strokeDasharray="3 8"/>
 <g transform="translate(0 -50)" stroke="#ffad66" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none">
 {kind==="epi"?<><path d="M95 225v-25a65 65 0 0 1 130 0v25M160 135v48M82 225h156v20H82z"/><path d="M115 258v27l45 25 45-25v-27"/></>:kind==="fire"?<path d="M169 105c19 57-32 69-11 106 15-5 27-20 30-38 50 48 58 98 17 129-44 34-111 5-111-49 0-48 41-72 75-148z"/>:kind==="height"?<><path d="M90 310h140M110 310V120h100v190M110 150h100M110 190h100M110 230h100M110 270h100"/><path d="M245 105v195" strokeWidth="5" strokeDasharray="9 8"/></>:kind==="construction"?<path d="M75 310h170M95 310V150h90v160M185 310V215h45v95M110 175h20m20 0h20m-60 40h20m20 0h20m-60 40h20m20 0h20"/>:<path d="M160 120l80 35v65c0 45-33 75-80 96-47-21-80-51-80-96v-65zM120 220l28 28 53-65"/>}
 </g><path d="M16 16h40M16 16v40M304 16h-40M304 16v40M16 410v-40M16 410h40M304 410v-40M304 410h-40" stroke="#f97316" strokeWidth="2" opacity=".65"/>
 </svg>;
}
