(function(){
  'use strict';
  const $=id=>document.getElementById(id), body=document.body, app=$('app');
  const q=new URLSearchParams(location.search), reduce=matchMedia('(prefers-reduced-motion:reduce)').matches, still=reduce||q.has('still');
  if(still){ app.classList.remove('intro'); body.classList.add('still'); }
  const SCRS=['overview','search','ai','orders','roadmap','log','health','brief'];
  let scr=SCRS.includes(q.get('s'))?q.get('s'):'overview';
  let theme=(q.get('t')||localStorage.getItem('owp-theme'))==='white'?'white':'black';
  let metric=['clk','ai','imp','ord','org'].includes(q.get('m'))?q.get('m'):'clk', tableOn=false, logF='all', gapsAll=false, ready=false, lastW=0, busy=false;
  let V=null, R={}, state='open', justActed=false;

  /* ================= formatting ================= */
  const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONL=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const num=v=>v==null||isNaN(v)?'—':Math.round(v).toLocaleString('en-GB');
  const dec1=v=>v==null?'—':(Math.round(v*10)/10).toFixed(1);
  const posf=v=>v==null?'—':String(Math.round(v*10)/10);
  const gbp=v=>v==null?'—':'£'+Number(v).toFixed(2);
  const pd=s=>new Date((s.length===7?s+'-01':s.slice(0,10))+'T00:00:00Z');
  const fd=s=>{ if(!s) return '—'; if(/^\d{4}-\d{2}$/.test(s)) return MON[+s.slice(5,7)-1]; const d=pd(s); return d.getUTCDate()+' '+MON[d.getUTCMonth()]; };
  const fdy=s=>{ const d=pd(s); return d.getUTCDate()+' '+MON[d.getUTCMonth()]+' '+d.getUTCFullYear(); };
  const days=(a,b)=>Math.round((pd(b)-pd(a))/864e5);
  const addD=(s,n)=>new Date(pd(s).getTime()+n*864e5).toISOString().slice(0,10);
  const r2=v=>{ if(v==null) return '—'; if(v<100) return num(v); const p=Math.pow(10,Math.floor(Math.log10(v))-1); return num(Math.round(v/p)*p); };
  const signed=v=>(v>0?'+':v<0?'−':'±')+num(Math.abs(v));
  const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  // Owner text: escaped, **bold** allowed, {tokens} filled from the live feed.
  function tok(s){ if(!V) return s; const K=V.kpi;
    const map={impFirst:r2(K.imp.firstV),firstMonth:K.imp.firstD?MONL[pd(K.imp.firstD).getUTCMonth()]:'—',clk:num(K.clk.v),clkPrior:num(K.clk.prior),ai:num(K.ai.v),imp:num(K.imp.v),impRound:r2(K.imp.v),pos:dec1(K.pos.v),date:V.feed.last?fd(V.feed.last):'—',name:V.property.name};
    return String(s).replace(/\{(\w+)\}/g,(m,k)=>k in map?map[k]:m); }
  const md=s=>esc(tok(s==null?'':s)).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
  const lc=s=>s&&s.length>1&&s[1]===s[1].toLowerCase()?s[0].toLowerCase()+s.slice(1):s;

  /* ================= icons ================= */
  const svg=(p,sw)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw||2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC={up:svg('<path d="M12 19V5M6 11l6-6 6 6"/>',2.8),dn:svg('<path d="M12 5v14M6 13l6 6 6-6"/>',2.8),al:svg('<path d="M12 9v4M12 17h.01M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',2.2),
    ck:svg('<path d="m5 12 5 5 9-10"/>',2.8),cl:svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',2.2),pr:svg('<path d="M12 3a9 9 0 1 0 9 9"/>',2.4),
    arr:svg('<path d="M7 17 17 7M9 7h8v8"/>'),ar:svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),bk:svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),info:svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',2),
    q:svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01"/>',2),you:svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',1.9),
    prt:svg('<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7Z"/>',1.8),
    cal:svg('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',1.8),
    spark:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.8 5.6L19.5 9l-5.7 1.6L12 16l-1.8-5.4L4.5 9l5.7-1.4z"/><circle cx="19" cy="18" r="2"/></svg>'};
  const KI={ord:svg('<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',1.8),clk:svg('<path d="M9 3.5 9 14l2.6-2.3 2 4.6 2-.9-2-4.5 3.4-.2L9 3.5Z"/>',1.7),ai:IC.spark,
    imp:svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',1.8),pos:svg('<path d="M5 20V10M12 20V4M19 20v-7"/>',1.9),
    pg:svg('<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/>',1.7),gbp:svg('<path d="M16 6.5A4 4 0 0 0 9 9v9M7 13h7M7 18h10"/>',1.9),cart:svg('<circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/>',1.8),
    iss:svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',1.9),q:svg('<path d="M4 6h16M4 12h10M4 18h7"/>',1.9)};
  const TABS=[['overview','Overview',svg('<rect x="3" y="3" width="8" height="8" rx="2.5"/><rect x="13" y="3" width="8" height="8" rx="4"/><rect x="3" y="13" width="8" height="8" rx="4"/><rect x="13" y="13" width="8" height="8" rx="2.5"/>',1.8)],
    ['search','Search',svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',1.9)],['ai','AI visibility',IC.spark],['orders','Orders',KI.ord],
    ['roadmap','Roadmap',svg('<path d="M5 21V4M5 4h12l-2 4 2 4H5"/>',1.8)],['log','Work log',svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 10h6M9 14h6M9 18h3"/>',1.8)],
    ['health','Data health',svg('<path d="M3 12h4l2-6 4 12 2-6h6"/>',1.8)]];
  const MET={clk:{label:'Search clicks',per:'Search clicks, rolling 28 days',unit:'clicks',w:28,src:'Search Console'},
    ai:{label:'AI visits',per:'Visits from AI tools, rolling 28 days',unit:'AI visits',w:28,src:'Google Analytics'},
    imp:{label:'Impressions',per:'Search impressions, rolling 7 days',unit:'impressions',w:7,src:'Search Console'},
    org:{label:'Google visits',per:'Visits from Google search, rolling 28 days',unit:'visits',w:28,src:'Google Analytics'},
    ord:{label:'Orders',per:'Orders',unit:'orders'}};
  const ST={ask:['acc',IC.cl],ok:['good',IC.ck],good:['good',IC.ck],warn:['warn',IC.al],prog:['prog',IC.pr],acc:['acc',''],hold:['',''],'':['','']};
  const stc=k=>(ST[k]||ST[''])[0], sti=k=>(ST[k]||ST[''])[1];

  /* ================= helpers ================= */
  const card=(id,cls,title,sub,right,inner,source)=>`<section class="card ${cls}" id="${id}" aria-labelledby="${id}-t"><div class="ch"><h2 id="${id}-t">${title}</h2>${sub?`<span class="sub">${sub}</span>`:''}${right?`<span class="rt">${right}</span>`:''}</div>${inner}${source?`<p class="src">${source}</p>`:''}</section>`;
  const go=(s,t)=>`<a class="lnk" href="?s=${s}" data-go="${s}">${t}${IC.ar}</a>`;
  const norec=(what)=>`<div class="norec">${IC.info}<span>${what||'No owner records for this yet.'} Nothing is shown as zero.</span></div>`;
  const note=(ic,html)=>html?`<div class="note">${ic}<span>${html}</span></div>`:'';
  function kpi(o,click){ const tag=click?'button':'div';
    const val=o.na?`<span class="tv na">${o.na}</span>`:`<span class="tv tn"><span data-n="${Number(o.n)}" data-dec="${Number(o.dec)||0}" data-pre="${esc(o.pre||'')}">${o.v}</span>${o.of?`<small>${o.of}</small>`:''}</span>`;
    const zero=String(o.bd||'').startsWith('±'), flat=o.dir==='dnflat'||o.dir==='upflat';
    const bd=o.bd?`<span class="bd ${zero?'flat':flat?'flat dn':o.dir||''}">${zero||o.dir==='flat'?'':o.dir==='down'||o.dir==='dnflat'?IC.dn:IC.up}${esc(o.bd)}</span>`:'';
    return `<${tag} class="kpi" ${click?`type="button" data-m="${o.k}" aria-pressed="${o.k===metric}"`:''}><span class="kh">${o.ic.replace('<svg','<svg class="ki"')}${o.label}${click?`<span class="arr" aria-hidden="true">${IC.arr}</span>`:''}</span><span class="kv">${val}${bd}</span><span class="ks"><span class="w">${o.w||''}</span>${o.l2?`<span>${o.l2}</span>`:''}${o.cau?`<span class="cau">${IC.al}${o.cau}</span>`:''}</span></${tag}>`; }
  const bars=(rows,max,o={})=>`<ul class="bl">${rows.map(r=>`<li class="${r.ctx?'ctx':''}"><span class="nm"><span class="nt">${r.n}</span>${r.tag?`<em>${r.tag}</em>`:''}</span><span class="vl tn">${r.vt||num(r.v)}${r.vs?`<small>${r.vs}</small>`:''}</span><span class="bt">${(r.parts||[[r.v,'']]).map(p=>`<i class="${p[1]}" style="width:${Math.max(1.5,p[0]/(max||1)*100)}%"></i>`).join('')}</span>${r.sm?`<span class="sm">${r.sm}</span>`:''}</li>`).join('')}</ul>`;
  const arr=x=>Array.isArray(x)?x:[];
  const toast=(t)=>{ const el=$('toast'); el.textContent=t; el.hidden=false; clearTimeout(toast.t); toast.t=setTimeout(()=>el.hidden=true,4200); };

  /* ================= live figures ================= */
  const K=()=>V.kpi, asOf=()=>V.feed.last?fd(V.feed.last):'—', runOf=()=>V.feed.lastRun?fd(V.feed.lastRun):'—';
  const small=v=>v!=null&&v<30;
  function kClicks(click){ const k=K().clk, w=K().wk;
    if(k.v==null&&w.last7!=null) return {k:'clk',label:'Search clicks',ic:KI.clk,v:num(w.last7),n:w.last7,bd:w.base!=null?signed(w.last7-w.base):'',dir:w.base!=null&&w.last7<w.base?(w.last7<w.base*.9?'down':'dnflat'):'',w:`7 days, as of ${asOf()}`,l2:w.base!=null?`a typical week is ${num(w.base)}`:'',cau:small(w.last7)?'small numbers':''};
    if(k.v==null) return {k:'clk',label:'Search clicks',ic:KI.clk,na:'No data',w:'Search Console'};
    return {k:'clk',label:'Search clicks',ic:KI.clk,v:num(k.v),n:k.v,bd:k.prior!=null?signed(k.v-k.prior):'',dir:k.prior!=null&&k.v<k.prior?(k.v<k.prior*.9?'down':'dnflat'):'',w:`28 days, as of ${asOf()}`,l2:k.prior!=null?`was ${num(k.prior)}`:'',cau:k.low||small(k.v)?'small numbers':''}; }
  function kAi(){ const k=K().ai; if(k.v==null) return {k:'ai',label:'AI visits',ic:KI.ai,na:'No data',w:'Google Analytics'};
    const c=k.cmp; return {k:'ai',label:'AI visits',ic:KI.ai,v:num(k.v),n:k.v,bd:c?signed(k.v-c.v):'',dir:c&&k.v<c.v?(k.v<c.v*.9?'down':'dnflat'):'',w:`28 days, as of ${asOf()}`,l2:c?`was ${num(c.v)} as of ${fd(c.d)}`:'no earlier 28 days yet',cau:small(k.v)?'small numbers':''}; }
  function kImp(short){ const k=K().imp; if(k.v==null) return {k:'imp',label:'Impressions',ic:KI.imp,na:'No data',w:'Search Console'};
    const ch=k.prior?(k.v-k.prior)/k.prior:null, flat=ch!=null&&Math.abs(ch)<.1;
    return {k:'imp',label:'Impressions',ic:KI.imp,v:num(k.v),n:k.v,bd:k.prior!=null?signed(k.v-k.prior):'',dir:ch==null?'':flat?(ch<0?'dnflat':'upflat'):ch<0?'down':'',w:`7 days, as of ${asOf()}`,l2:k.prior!=null?`was ${num(k.prior)}${short?'':' the week before'}${flat?', about the same':''}`:''}; }
  function kOrg(){ const k=K().org; if(k.v==null) return {k:'org',label:'Google visits',ic:TABS[1][2],na:'No data',w:'Google Analytics'};
    return {k:'org',label:'Google visits',ic:TABS[1][2],v:num(k.v),n:k.v,bd:k.prior!=null?signed(k.v-k.prior):'',dir:k.prior!=null&&k.v<k.prior?(k.v<k.prior*.9?'down':'dnflat'):'',w:`28 days, as of ${asOf()}`,l2:k.prior!=null?`was ${num(k.prior)}`:'',cau:small(k.v)?'small numbers':''}; }
  function kOrders(){ const o=R.orders; if(!o) return {k:'ord',label:'Orders',ic:KI.ord,na:'Not recorded',w:'No order records'};
    return {k:'ord',label:'Orders',ic:KI.ord,v:num(o.count),n:o.count,w:esc(o.window),l2:o.verified!=null?`${num(o.verified)} verified${o.verified_gbp!=null?', '+gbp(o.verified_gbp):''}`:''}; }

  function headOverview(){ const k=K(), parts=[];
    if(k.clk.v!=null&&k.clk.prior){ const r=k.clk.v/k.clk.prior;
      parts.push(r>=2?`Search clicks more than doubled to ${num(k.clk.v)} in 28 days`:r>=1.2?`Search clicks rose to ${num(k.clk.v)} in 28 days, from ${num(k.clk.prior)}`:r<=.8?`Search clicks fell to ${num(k.clk.v)} in 28 days, from ${num(k.clk.prior)}`:`Search clicks held at about ${num(k.clk.v)} in 28 days`); }
    else if(k.clk.v!=null) parts.push(`Search clicks: ${num(k.clk.v)} in 28 days`);
    else if(k.clk.pct!=null){ const p=k.clk.pct, a=Math.abs(Math.round(p));
      parts.push(p>=20?`Search clicks were up ${a}% on the previous 28 days`:p<=-20?`Search clicks were down ${a}% on the previous 28 days`:`Search clicks held steady on the previous 28 days (${p>0?'+':p<0?'−':'±'}${a}%)`); }
    let s=parts.join('');
    if(k.ai.v!=null) s+=(s?', and ':'')+`AI tools sent ${num(k.ai.v)} visits`;
    s=s?`<b>${s}.</b>`:'<b>No collector runs yet.</b>';
    const w=k.wk; let tail='';
    if(w.last7!=null&&w.base){ const r=w.last7/w.base; tail=r<.6?'The last week was quieter':r>1.4?'The last week was busier':'The last week was typical'; }
    if(V.update.active) tail=(tail?tail+' while':'')+(tail?' Google’s core update runs':'Google’s core update is running');
    if(tail) s+=' '+tail+'.';
    if(V.decision&&state==='open') s+=' One decision is waiting.';
    return s; }
  function headSearch(){ const k=K(); let s='';
    if(k.imp.v!=null){ s=`Google shows the site about ${r2(k.imp.v)} times a week`;
      if(k.imp.firstV&&k.imp.firstD&&k.imp.firstD!==V.feed.last){ const r=k.imp.v/k.imp.firstV, m=MONL[pd(k.imp.firstD).getUTCMonth()];
        s+=r>=1.5?`, up from about ${r2(k.imp.firstV)} in ${m}`:r<=.67?`, down from about ${r2(k.imp.firstV)} in ${m}`:`, about the same as in ${m}`; }
      s='<b>'+s+'.</b>'; }
    if(k.clk.v!=null) s+=` ${k.clk.v<100?'Clicks are still small':'Clicks'}: ${num(k.clk.v)} in 28 days.`;
    else if(k.wk.last7!=null) s+=` Clicks: ${num(k.wk.last7)} in the last 7 days.`;
    if(R.heads&&R.heads.search) s+=' '+md(R.heads.search);
    return s||'<b>No search data yet.</b>'; }
  function headAi(){ const k=K(); let s=k.ai.v!=null?`<b>AI tools sent ${num(k.ai.v)} visits in 28 days.</b>`:'<b>No AI visit data yet.</b>';
    if(R.heads&&R.heads.ai) s+=' '+md(R.heads.ai); return s; }
  function headLog(){ const L=logRows(); if(!L.length) return '<b>No work log entries yet.</b>';
    const first=L[L.length-1].date; return `<b>${L.length} entries since ${MONL[pd(first).getUTCMonth()]}:</b> what we shipped, fixed, measured and learned.`; }
  function headHealth(){ const S=sources(), auto=S.filter(s=>s[3]===1||s[3]===2).length, tot=S.filter(s=>s[3]===2).map(s=>s[0]);
    const lt=late();
    let s=(lt?`<b>No new collector run since ${fdy(V.feed.generatedAt)}, ${lt.ago} ago.</b> ${ahead()?'Click, impression and Analytics totals since then come straight from Google. The rest is from that run.':'The figures are from that run.'} `:'')+`<b>${auto} of ${S.length} sources are read automatically${tot.length?`, and ${tot.join(' and ')} only as totals`:''}.</b>`;
    const g=biggestGap(); if(g) s+=` There are no daily snapshots for ${fd(g[0])} – ${fd(g[1])}, so charts show a gap there.`;
    return s; }
  const HEAD={overview:['Overview',headOverview],search:['Search',headSearch],ai:['AI visibility',headAi],
    orders:['Orders',()=>R.heads&&R.heads.orders?md(R.heads.orders):(R.orders?'':'<b>No order records yet.</b>')],
    roadmap:['Roadmap',()=>(V.update.active?'<b>Google’s core update is running, so pages don’t change until it settles.</b> ':'')+(R.heads&&R.heads.roadmap?md(R.heads.roadmap):'')],
    log:['Work log',headLog],health:['Data health',headHealth]};
  function biggestGap(){ let b=null; for(const g of V.feed.gaps){ if(!b||days(g[0],g[1])>days(b[0],b[1])) b=g; } return b; }
  // Days the collector missed that were rebuilt later from the sources' own history.
  const REB=()=>arr(V.feed.rebuilt), rTxt=l=>l.map(r=>r[0]===r[1]?fd(r[0]):`${fd(r[0])} – ${fd(r[1])}`).join(', '), rebTxt=()=>rTxt(REB());
  // Days with no run at all, worked out from the owner's own Google connection.
  const DIR=()=>arr(V.feed.direct), FILL=()=>[...REB().map(r=>[r[0],r[1],'rebuilt later']),...DIR().map(r=>[r[0],r[1],'read straight from Google'])];
  const fillOf=d=>{ const r=FILL().find(r=>d>=r[0]&&d<=r[1]); return r?r[2]:''; };
  const fillTxt=()=>[REB().length?`${rebTxt()} rebuilt later`:'',DIR().length?`${rTxt(DIR())} read straight from Google`:''].filter(Boolean).join(', ');
  // The collector runs every morning. Past 36 hours without a new run, every screen says so.
  const LATE_H=36;
  // True when the newest day on the charts came from Google, not from a run.
  const ahead=()=>!!(V.feed.lastRun&&V.feed.last>V.feed.lastRun);
  function late(){ const g=V&&V.feed.generatedAt, t=g?Date.parse(g):NaN; if(isNaN(t)) return null; const h=(Date.now()-t)/36e5;
    return h>LATE_H?{ago:h<48?`${Math.floor(h)} hours`:`${Math.floor(h/24)} days`}:null; }

  function headHTML(s){ const h=HEAD[s];
    const lt=late(), upd=V.feed.generatedAt?(lt?`No new run since ${fdy(V.feed.generatedAt)}`:`Updated ${fdy(V.feed.generatedAt)}`):'No collector run yet';
    const sub=lt?`The last collector run was ${lt.ago} ago`:'Dates differ by source, each card says which';
    return `<div class="head"><div class="ht"><h1>${h[0]} <span class="chip live">Live data</span></h1><p class="lede">${h[1]()}</p></div>
      <div class="hr"><span class="date${lt?' late':''}">${lt?IC.al:IC.cal}<span>${upd}<small>${sub}</small></span></span><a class="cta" href="?s=brief" data-go="brief">Client brief${IC.arr}</a></div></div>`; }

  /* ================= decision ================= */
  const D=()=>V.decision;
  function decText(){ const n=D(); const conf=n.conf>=3?'Moderate':'Early signal';
    const p=n.headMissing&&n.head?`Google showed it <b>${num(n.missed)} times in 28 days</b> for searches it doesn’t answer. Its main one, “${esc(n.head)}”, isn’t on the page at all (${num(n.headImpr)} times, position ${posf(n.headPos)}).`
      :`Google showed it <b>${num(n.missed)} times in 28 days</b> for searches the page never mentions. The biggest is “${esc(n.biggest)}”.`;
    const cn=(n.lowVolume?'Small numbers':'Enough data to act on')+(V.update.active?', and rankings move during a core update.':'.');
    const foot=n.proposalOnly&&V.update.active?'We draft now and publish once the update settles. You see it before it goes live.':'We draft it, and you see it before it goes live.';
    return {t:`Fill the gaps on the ${esc(lc(n.name))} page`,hl:esc(lc(n.name)),p,conf:n.conf,confL:conf,confN:cn,foot,plan:`Draft the ${esc(lc(n.name))} page gaps`}; }
  // Plain names for the collector's routes. Only content gaps have a decision in the portal so far.
  const ROUTE={'content-gap':'Fill the searches the pages miss',recovery:'Find out why clicks fell','ctr-outlier':'Rewrite titles that are seen but not clicked',
    'index-health':'Fix pages Google isn’t indexing',consolidation:'Merge pages that compete for the same searches',maintenance:'Keep it steady and watch for slow decline',
    restricted:'Hold page changes for now','insufficient-data':'Not enough data to recommend a step','measurement-gap':'Fix the tracking first',outage:'Check the site is up',
    'pre-launch':'Not launched yet',new:'New site: let the data build up','no-traction':'Win the first clicks',growth:'Find new searches to target','ai-goal':'Grow visits from AI tools',stable:'Nothing to change'};
  function nextHTML(){ const n=D();
    if(!n){ const rt=V.route, when=V.feed.lastRun?fd(V.feed.lastRun):'';
      const h=rt?esc(ROUTE[rt.id]||'Collector route: '+rt.id):'No decision waiting';
      const p=!V.feed.last?'The first collector run has not arrived yet.':rt?`The ${when} run points here${rt.notes?`: ${esc(rt.notes)}`:''}. There is nothing to approve in the portal: it only asks for your OK on content-gap drafts so far.`:`The ${when} run found nothing that needs your OK.`;
      return `<section id="next" class="s4 tf nodec" data-s="none" aria-labelledby="nx-t"><div class="nh"><span class="npill">${IC.spark}${rt?'Collector’s next step':'Recommended next step'}</span></div>
      <h3 id="nx-t">${h}</h3><p>${p}</p></section>`; }
    const x=decText(), t=x.t.replace(x.hl,`<em>${x.hl}</em>`);
    return `<section id="next" class="s4 tf" data-s="${state}" aria-labelledby="nx-t">
      <div class="nh"><span class="npill">${IC.spark}Recommended next step</span><span class="npill q" id="nx-st"></span></div>
      <h3 id="nx-t">${t}</h3><p>${x.p}</p>
      <div class="conf"><div class="cl"><span>How sure we are</span><b>${x.confL}</b></div><div class="segs" role="img" aria-label="${x.conf} out of 5: ${x.confL}">${Array.from({length:10},(_,i)=>`<i class="${i<x.conf*2?'on':''}"></i>`).join('')}</div><small>${x.confN}</small></div>
      <div class="acts"><button class="ok" type="button" data-act="approve">Approve the draft</button><button class="no" type="button" data-act="hold">Not now</button></div>
      <p class="nxfoot">${x.foot}</p>
      <div class="done">${IC.ck}<span id="donetxt"></span><button type="button" data-act="undo">Undo</button></div></section>`; }

  /* ================= owner records ================= */
  const pageName=key=>{ const n=D(); if(n&&n.key===key) return lc(n.name); const p=String(key).split(':').slice(1).join(':'); const seg=p.split('/').filter(Boolean).pop()||'home'; const s=seg.replace(/[-_]+/g,' '); return s.charAt(0).toUpperCase()+s.slice(1); };
  function logRows(){ const L=arr(R.log&&R.log.rows).filter(r=>Array.isArray(r)&&/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/.test(String(r[0]))).map(r=>({date:r[0],title:esc(r[1]),note:esc(r[2]||''),kind:r[3]||'',label:esc(r[4]||''),own:false}));
    for(const e of V.events){ if(e.action==='undo') continue; const nm=esc(pageName(e.key));
      L.push({date:e.at.slice(0,10),title:e.action==='approve'?`You approved the ${nm} draft`:`You said not now to the ${nm} draft`,note:'',kind:'you',label:e.action==='approve'?'Approved':'Not now',own:true,at:e.at}); }
    const key=r=>r.at||(r.date.length===7?r.date+'-00':r.date+'T00'); return L.sort((a,b)=>key(b)>key(a)?1:key(b)<key(a)?-1:0); }
  function sources(){ const f=V.feed, last=f.lastRun?fd(f.lastRun):'not read', g=biggestGap();
    const rows=[];
    const lt=!!late();
    if(f.runs){ rows.push(['Google Analytics','Daily collector, 28-day totals',last,f.sources.ai_sessions_28d==='ok'||f.sources.organic_sessions_28d==='ok'?2:0,'No daily breakdown stored',lt]);
      rows.push(['Search Console','Daily collector, pages and searches',last,f.sources.pages_28d==='ok'||f.sources.query_windows==='ok'?1:0,g?`No snapshots ${fd(g[0])} – ${fd(g[1])}`:`Every day since ${fd(f.first)}${FILL().length?`, ${fillTxt()}`:''}`,lt]); }
    for(const s of arr(R.sources)) rows.push([esc(s[0]),esc(s[1]),esc(s[2]),Number(s[3])||0,esc(s[4]||'')]);
    return rows; }

  // The owner's read-only Google connection: what it is doing, and the way in to set it up.
  const GERR={no_access:'no access with your logins',api_off:'the API is switched off in Google',expired:'needs signing in again',bad_client:'Google refused the app details',busy:'Google is busy',no_answer:'Google did not answer'};
  function googleHTML(){ const g=V.google||{logins:0,good:0,sources:[]}, nm={gsc:'Search Console',ga4:'Analytics'};
    const st=(s)=>{ const r=arr(g.sources).find(x=>x.source===s); return `<li><i class="${r&&!r.error&&!r.differs&&r.to?'':'o'}"></i>${nm[s]}<span>${!r?'Not read yet':r.error?GERR[r.error]||GERR.no_answer:r.differs?'does not match the daily run, so not used':r.to?`Read to ${fd(r.to)}`:'Nothing yet'}</span></li>`; };
    if(!g.logins) return `<p class="cmpcap" style="margin:4px 0 14px;font-size:14px;color:var(--ink2)">${arr(g.sources).some(x=>x.to)?'Not connected now. Figures already read are kept, and nothing new is read until you connect again.':'Not connected. Once it is, the portal reads Search Console and Analytics itself, so a missed daily run leaves no hole in the charts.'}</p><a class="btn2" href="/portal/google">Connect Google${IC.ar}</a>`;
    return `${g.good<g.logins?`<p class="cmpcap" style="margin:4px 0 10px;font-size:14px;color:var(--warn)">A Google login needs signing in again.</p>`:''}<ul class="srcs">${st('gsc')}${st('ga4')}</ul><a class="btn2" style="margin-top:14px" href="/portal/google">Manage connection${IC.ar}</a>`; }

  /* ================= screens ================= */
  function scrOverview(){
    const ks=[R.orders?kOrders():kOrg(),kClicks(),kAi(),kImp()];
    const land=R.land?arr(R.land.rows).slice(0,5).map(r=>({n:esc(r[0]),v:r[1]+(r[2]||0),parts:r[2]?[[r[1],''],[r[2],'c2']]:null,vt:num(r[1]+(r[2]||0)),vs:r[2]?`${num(r[1])} + ${num(r[2])}`:''})):[];
    const lmax=Math.max(1,...land.map(r=>r.v));
    const strip=(a)=>`<div class="dots" aria-hidden="true">${a.map(c=>`<i class="${c==='y'?'y':c==='x'?'x':''}"></i>`).join('')}</div>`;
    const P=R.panel, groups=P?arr(P.groups):[];
    const ans=groups.map(g=>{ const all=arr(g.rows).join('').replace(/r/g,'n').split(''), live=all.filter(c=>c!=='x'), y=live.filter(c=>c==='y').length;
      return `<div><div class="h"><b class="tn">${y}</b> of ${live.length} ${esc(g.short||g.name)}${g.tag?`<span class="tag ${g.tagOk?'ok':''}">${esc(g.tag)}</span>`:''}</div>${strip(live)}</div>`; }).join('');
    const G=V.gapsRows, gsum=G.reduce((a,g)=>a+g.missed,0), gmax=Math.max(1,...G.slice(0,4).map(g=>g.missed));
    return `<div class="grid ov">
      <div class="kpis" id="kpis">${ks.map(o=>kpi(o,true)).join('')}</div>
      <section class="card" id="trend" aria-labelledby="ch-t"><div class="ch"><h2 id="ch-t"></h2><div class="lgd" id="lgd"></div>
        <div class="rt"><div class="seg" role="group" aria-label="Show as"><button type="button" data-tv="0">Chart</button><button type="button" data-tv="1">Table</button></div></div></div>
        <div class="plotw" id="plotw"><div id="chbody"></div></div><p class="src" id="chsrc"></p></section>
      ${nextHTML()}
      ${card('ovland','s4','Where AI visitors land','',go('ai','AI visibility'),land.length?bars(land,lmax)+note(IC.info,md(R.land.overviewNote)):norec(),R.land?md(R.land.source):'')}
      ${card('ovans','s4','Named in AI answers','',go('ai','AI visibility'),groups.length?`<div class="ds3">${ans}</div>`:norec('No AI answer panel recorded yet.'),P?md(P.source):'')}
      ${card('ovgap','s4','Searches our pages miss','',go('search','Search'),G.length?`<p class="cmpcap" style="margin:10px 0 0;font-size:13.5px;color:var(--ink2)"><b style="color:var(--ink);font-weight:600">${num(gsum)} impressions</b> on ${G.length} page${G.length===1?'':'s'} went to searches the page never mentions.</p>`+bars(G.slice(0,4).map(g=>({n:esc(g.name),v:g.missed,tag:g.headMissing?'Main search missing':''})),gmax):norec('The latest run found no searches the pages miss.'),`Search Console · 28 days, as of ${asOf()}`)}
      ${card('plancard','s5','Plan for the next 30 days','In priority order',go('roadmap','Roadmap'),'<ol class="rows" id="plan"></ol>')}
      ${card('logcard','s4','Work log','Latest',go('log','View all'),'<ul class="rows" id="log"></ul>')}
      ${card('gauge','s3','Data health','',go('health','Details'),gaugeHTML(true))}
    </div>`; }

  function scrSearch(){
    const k=K(), ps=R.pagesSeen;
    const ks=[kClicks(),kImp(true),
      k.pos.v!=null?{label:'Average position',ic:KI.pos,v:dec1(k.pos.v),n:k.pos.v,dec:1,w:'Top 10 pages, by clicks',l2:`28 days, as of ${runOf()}`}:{label:'Average position',ic:KI.pos,na:'No data',w:'Search Console'},
      ps?{label:'Pages seen in Google',ic:KI.pg,v:num(ps.v),n:ps.v,bd:ps.prior!=null?signed(ps.v-ps.prior):'',w:esc(ps.window),l2:ps.prior!=null?`was ${num(ps.prior)} in the 28 days before`:''}:{label:'Pages seen in Google',ic:KI.pg,na:'Not recorded',w:'Search Console page table'}];
    const G=V.gapsRows, rows=gapsAll?G:G.slice(0,5), gmax=Math.max(1,...G.map(g=>g.missed)), dk=D()?D().page:'';
    const B=R.ba, w=k.wk;
    const wkSt=w.last7!=null&&w.base?(w.last7<w.base*.6?`<span class="st warn">${IC.al}Quieter</span>`:w.last7>w.base*1.4?`<span class="st good">${IC.ck}Busier</span>`:'<span class="st">Typical</span>'):'';
    const org=k.org;
    return `<div class="grid">
      <div class="kpis">${ks.map(o=>kpi(o)).join('')}</div>
      <section class="card s8" id="scat" aria-labelledby="sc-t"><div class="ch"><h2 id="sc-t">Pages by position</h2><span class="sub">Bigger dot, more clicks</span></div>
        ${R.pages?`<div class="scw" id="scw"><div id="scbody"></div></div>${note(IC.info,md(R.pages.note))}<p class="src">${md(R.pages.source)}</p>`:norec('No Search Console page table recorded yet.')}</section>
      ${card('ba','s4','Before and after','',B?`<span class="sub">${esc(B.sub||'same length')}</span>`:'',B?`<div class="ba">${arr(B.rows).map(r=>{const m=Math.max(r[1],r[2],1);return `<div class="r"><h4>${esc(r[0])}<b class="tn">${signed(r[2]-r[1])}</b></h4><div class="p"><span>${esc(B.before)}</span><i style="width:${r[1]/m*100}%"></i><b class="tn">${num(r[1])}</b></div><div class="p c"><span>${esc(B.after)}</span><i style="width:${r[2]/m*100}%"></i><b class="tn">${num(r[2])}</b></div></div>`;}).join('')}</div>${note(IC.cl,md(B.note))}`:norec(),B?md(B.source):'')}
      <section class="card s8" id="gaps" aria-labelledby="gp-t"><div class="ch"><h2 id="gp-t">Searches our pages don’t answer</h2><span class="sub">Google showed the page, but the page never mentions the search</span></div>
        ${G.length?`<div class="tw"><table><thead><tr><th>Page</th><th>Missed impressions</th><th class="ph-h">Biggest missed search</th><th class="r ph-h">Its position</th></tr></thead><tbody>
        ${rows.map(g=>`<tr class="${g.page===dk?'hi':''}"><td>${esc(g.name)}${g.headMissing?` <span class="tag" style="margin-left:4px">Main search missing</span>`:''}<small class="pq">“${esc(g.q)}” · position ${posf(g.qp)}</small></td><td><span class="mb"><b class="tn">${num(g.missed)}</b><i style="width:${g.missed/gmax*110}px"></i></span></td><td class="q ph-h" title="${esc(g.q)}">“${esc(g.q)}” <span style="color:var(--ink3)">${num(g.qi)}</span></td><td class="r tn ph-h">${posf(g.qp)}</td></tr>`).join('')}
        </tbody></table></div>
        ${G.length>5?`<button class="btn2 more" type="button" data-more>${gapsAll?'Show top 5':`Show all ${G.length} pages`}</button>`:''}`:norec('The latest run found no searches the pages miss.')}
        <p class="src">Search Console · 28 days, as of ${runOf()} · the number after each search is how often Google showed it</p></section>
      ${card('wk','s4','This week','',wkSt,(w.last7!=null?`<div class="pair"><div class="lo"><b class="tn">${num(w.last7)}</b><span>clicks in the last 7 days</span></div><div><b class="tn">${num(w.base)}</b><span>in a typical week</span></div></div>`:norec('No weekly figure yet.'))
        +(V.update.active?note(IC.info,'<b>Google’s core update is running.</b> Rankings move for everyone during it, so we watch and don’t change pages until it settles.'):'')
        +(org.v!=null?note(IC.info,`<b>${num(org.v)} visits from Google search</b> in 28 days${org.engaged!=null?`, ${num(org.engaged)} of them engaged`:''}.${org.prior!=null?` Was ${num(org.prior)}.`:''} (Google Analytics)`):''),`Search Console and Google Analytics · as of ${asOf()}`)}
    </div>`; }

  function scrAi(){
    const P=R.panel, groups=P?arr(P.groups):[], T=R.aiTools;
    const gcount=g=>{ const all=arr(g.rows).join(''); const live=all.replace(/x/g,''); return [ (live.match(/y/g)||[]).length, live.length ]; };
    // Luxury Trex names its groups buyer and product; other panels fall back to their own first two groups (brand checks last).
    const pool=groups.filter(g=>g.id!=='brand').concat(groups.filter(g=>g.id==='brand'));
    const buyer=groups.find(g=>g.id==='buyer')||pool[0], prod=groups.find(g=>g.id==='product')||pool.find(g=>g!==buyer);
    const tt=T?arr(T.rows):[], ttot=tt.reduce((a,r)=>a+r[1],0);
    const ks=[kAi(),
      tt.length?{label:'From '+esc(tt[0][0]),ic:KI.ai,v:num(tt[0][1]),n:tt[0][1],of:'of '+num(ttot),w:esc(T.window),l2:tt.slice(1).map(r=>esc(r[0])+' '+num(r[1])).join(' · ')}:{label:'Which AI tools',ic:KI.ai,na:'Not recorded',w:'Google Analytics'},
      buyer?(c=>({label:buyer.id==='buyer'?'Buyer questions':esc(buyer.name||'Panel questions'),ic:KI.q,v:num(c[0]),n:c[0],of:'of '+c[1],bd:buyer.change&&buyer.change.length<=18?buyer.change:'',dir:'flat',w:'answers that name '+esc(V.property.name),l2:buyer.change&&buyer.change.length>18?esc(buyer.change):esc(buyer.when||P.date||'')}))(gcount(buyer)):{label:'Buyer questions',ic:KI.q,na:'Not measured',w:'AI answer panel'},
      prod?(c=>({label:prod.id==='product'?'Product questions':esc(prod.name||'Panel questions'),ic:KI.q,v:num(c[0]),n:c[0],of:'of '+c[1],w:'answers that name '+esc(V.property.name),l2:esc(prod.when||P.date||'')}))(gcount(prod)):{label:'Product questions',ic:KI.q,na:'Not measured',w:'AI answer panel'}];
    const A=R.aim, am=A?arr(A.rows):[], mxv=Math.max(1,...am.map(r=>r[1]||0));
    const vb=am.map(([m,v])=>v==null?`<div class="col nd"><span class="v">No data</span><div class="bar"></div><span class="m">${esc(m)}</span></div>`:`<div class="col"><span class="v tn">${num(v)}</span><div class="bar ${v===0?'z':''}" style="height:${Math.max(1.5,v/mxv*150)}px"></div><span class="m">${esc(m)}</span></div>`).join('');
    const L=R.land, land=L?arr(L.rows).map(r=>({n:esc(r[0]),v:r[1]+(r[2]||0),parts:r[2]?[[r[1],''],[r[2],'c2']]:null,vt:num(r[1]+(r[2]||0)),vs:r[2]?`${esc(L.a||'First')} ${num(r[1])} · ${esc(L.b||'Second')} ${num(r[2])}`:'',tag:r[3]?esc(r[3]):''})):[];
    const eng=P?arr(P.engines):[];
    const mx=groups.map(g=>`<div class="blk"><h4>${esc(g.name)} <span>· ${esc(g.sub||'')}</span></h4>${eng.map((e,ei)=>{const row=String(arr(g.rows)[ei]||'').split(''), y=row.filter(c=>c==='y').length, v=row.filter(c=>c!=='x').length;
        return `<div class="row"><span class="en">${esc(e)}</span><span class="ds" style="--n:${Math.max(1,row.length)}">${row.map((c,pi)=>`<span class="d ${c==='n'?'':esc(c)}" title="${esc(arr(g.qs)[pi]||'')} · ${esc(e)}: ${{y:'named',r:'own page used, not named',n:'not named',x:'no answer'}[c]||''}"></span>`).join('')}</span><span class="ct tn">${y}<small> of ${v}</small></span></div>`;}).join('')}</div>`).join('');
    const C=R.cite, crow=C?arr(C.rows):[], cmax=Math.max(1,...crow.map(c=>c[1]));
    return `<div class="grid">
      <div class="kpis">${ks.map(o=>kpi(o)).join('')}</div>
      ${card('aimon','s5','AI visits by month','',`<span class="sub">Google Analytics</span>`,am.length?`<div class="vb">${vb}</div>${note(IC.info,md(A.note))}${tt.length?`<h4 class="mini">Which AI tools, ${esc(T.window)}</h4>${bars(tt.map(r=>({n:esc(r[0]),v:r[1]})),Math.max(1,ttot))}`:''}`:norec('No monthly export recorded yet.'),A?md(A.source):'')}
      ${card('land','s7','Where AI visitors land','',L&&L.sub?`<span class="sub">${esc(L.sub)}</span>`:'',land.length?bars(land,Math.max(1,...land.map(r=>r.v))).replace('class="bl"','class="bl tight"')+note(IC.al,md(L.note)):norec(),L?md(L.source):'')}
      ${card('panel','s8','Named in AI answers',P?esc(P.date):'',P&&P.next?`<span class="tag">Next run ${esc(P.next)}</span>`:'',groups.length?`<div class="mx">${mx}</div>
        <div class="mxl"><span><i class="d y" style="display:inline-block"></i>Named</span><span><i class="d r" style="display:inline-block"></i>Own page used, not named</span><span><i class="d" style="display:inline-block"></i>Not named</span><span><i class="d x" style="display:inline-block"></i>No answer</span></div>
        ${P.notMeasured?`<div class="nm-row"><span class="hz"></span>${md(P.notMeasured)}</div>`:''}
        ${arr(P.named).length?`<h4 class="mini">Where ${esc(V.property.name)} was named</h4><ul class="named">${arr(P.named).map(n=>`<li><i></i><span><b>${esc(n[0])}</b><br>${esc(n[1])}</span></li>`).join('')}</ul>`:''}
        ${note(IC.info,md(P.note))}`:norec('No AI answer panel recorded yet.'),P?md(P.source):'')}
      ${card('cite','s4','Who AI answers cite instead','',C&&C.of?`<span class="sub">of ${num(C.of)} answers</span>`:'',crow.length?bars(crow.map(c=>({n:`${esc(c[0])} <span class="tag ${c[3]?'ok':''}" style="margin-left:6px">${esc(c[2])}</span>`,v:c[1],ctx:!c[3]})),cmax)+note(IC.info,md(C.note)):norec(),C?md(C.source):'')}
    </div>`; }

  function scrOrders(){
    const O=R.orders, I=R.issues, iss=I?arr(I.rows):[];
    const ks=[kOrders(),
      O&&O.verified_gbp!=null?{label:'Verified revenue',ic:KI.gbp,v:gbp(O.verified_gbp),n:O.verified_gbp,dec:2,pre:'£',w:esc(O.verified_note||''),l2:'gross'}:{label:'Verified revenue',ic:KI.gbp,na:'Not recorded',w:'Stripe'},
      O&&O.checkouts?{label:'Checkouts started',ic:KI.cart,v:num(O.checkouts.n),n:O.checkouts.n,w:esc(O.checkouts.window),l2:esc(O.checkouts.note||'')}:{label:'Checkouts started',ic:KI.cart,na:'Not recorded',w:'Google Analytics'},
      I?{label:'Shop issues open',ic:KI.iss,v:num(iss.length),n:iss.length,w:'from the work log and plan',l2:`${iss.filter(r=>r[4]==='You').length} need you`}:{label:'Shop issues open',ic:KI.iss,na:'Not recorded',w:'Work log'}];
    const F=R.fun, fr=F?arr(F.rows):[], cols=[1,2,3,4,5], mx=cols.map(c=>Math.max(1,...fr.filter(r=>r[6]!=='bots').map(r=>r[c]||0)));
    const cell=(v,c,bots)=>v==null?`<td><span class="nr" title="Not recorded"><span class="nrl">Not recorded</span></span></td>`:`<td class="fc"><b class="tn">${num(v)}</b>${bots?'':`<i class="${v===0?'z':''}" style="width:${v===0?3:Math.max(4,v/mx[c-1]*90)}px"></i>`}</td>`;
    const T=R.tracked;
    return `<div class="grid">
      <div class="kpis">${ks.map(o=>kpi(o)).join('')}</div>
      ${card('fun','s8','From visit to order, by source','',`<span class="sub">counts, not rates</span>`,fr.length?`<div class="tw"><table class="fn"><thead><tr><th>Source</th><th>Visits</th><th>Engaged</th><th><span class="fl1">Added to cart</span><span class="fl2">Cart</span></th><th>Checkout</th><th>Bought</th></tr></thead><tbody>
        ${fr.map(r=>`<tr class="${r[6]==='hi'?'hi':''}"><td>${esc(r[0])}${r[6]==='bots'?' <span class="tag">Mostly bots</span>':''}</td>${cols.map(c=>cell(r[c],c,r[6]==='bots')).join('')}</tr>`).join('')}
        </tbody></table></div>${note(IC.info,md(F.note))}`:norec(),F?md(F.source):'')}
      ${card('olist','s4','Orders','',`<span class="sub">newest first</span>`,O&&arr(O.list).length?`<ul class="rows">${arr(O.list).map(o=>`<li><span class="dt">${esc(o.date)}</span><span class="t">${esc(o.title)} <small>${esc(o.note||'')}</small>${o.warn?`<small style="color:var(--pill-warn-ink)">${esc(o.warn)}</small>`:''}</span><span class="st ${stc(o.status)}">${sti(o.status)}${esc(o.label)}</span></li>`).join('')}</ul>`:norec('No order records yet.'),O?md(O.source):'')}
      ${card('iss','s6','Shop issues that can cost sales','',I?`<span class="sub">${iss.length} open</span>`:'',iss.length?`<ul class="rows">${iss.map(r=>`<li><span class="t">${esc(r[0])}<small>${esc(r[1])}</small></span><span class="who">${esc(r[4])}</span><span class="st ${stc(r[2])}">${sti(r[2])}${esc(r[3])}</span></li>`).join('')}</ul>`:norec('No open shop issues recorded.'),I?md(I.source):'')}
      ${card('trk','s6 tf','What’s tracked at checkout','','',T&&arr(T.rows).length?`<ul class="rows">${arr(T.rows).map(r=>`<li><span class="t">${esc(r[0])}<small>${esc(r[1])}</small></span><span class="st ${stc(r[2])}">${sti(r[2])}${esc(r[3])}</span></li>`).join('')}</ul>`:norec(),T?md(T.source):'')}
    </div>`; }

  /* roadmap */
  function ganttHTML(M){ const R0=M.from, RN=Math.max(1,days(M.from,M.to)), rd=s=>days(R0,s), rp=v=>(Math.max(0,Math.min(RN,v))/RN*100).toFixed(2)+'%', tdy=rd(V.today);
    const sc=[[0,fd(M.from)]]; let c=pd(M.from); c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth(),1));
    for(let i=0;i<8;i++){ for(const dd of [1,15]){ const s=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth(),dd)).toISOString().slice(0,10); const v=rd(s); if(v>3&&v<RN-3) sc.push([v,fd(s)]); } c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth()+1,1)); }
    sc.push([RN-.6,fd(M.to)]);
    const band=V.update.active&&M.updateTo&&rd(M.updateTo)>tdy;
    return `<div class="gt gantt"><div class="scale">${sc.map(s=>`<span style="left:${rp(s[0])}">${s[1]}</span>`).join('')}</div>
      ${arr(M.lanes).map((L,li)=>`<div class="lane"><div class="ln">${esc(L.name)}<small>${esc(L.sub||'')}</small></div><div class="tk" style="--rows:2">
        ${band?`<div class="band up" style="left:${rp(tdy)};width:calc(${rp(rd(M.updateTo))} - ${rp(tdy)})"></div>${li===0?`<span class="bl0" style="left:${rp(tdy)}">Core update running · no page changes</span>`:''}`:''}
        ${tdy>=0&&tdy<=RN?`<div class="today" style="left:${rp(tdy)}${li?';top:0':''}">${li===0?'<b>Today</b>':''}</div>`:''}
        ${arr(L.items).map(it=>{const top=8+(it.row||0)*44+(li===0&&band?10:0), a=rd(it.from); if(it.kind==='ms') return `<span class="ms" style="left:${rp(a)};top:${top}px"><i></i>${esc(it.title)}</span>`;
          const b=rd(it.to||it.from), cut=a<0; return `<span class="it ${esc(it.kind||'')} ${cut?'cut':''}" style="left:${rp(a)};width:calc(${rp(b)} - ${rp(a)});top:${top}px" title="${esc(it.title)}">${it.kind==='ask'?IC.spark:it.kind==='wait'?IC.you:it.kind==='prog'?IC.pr:''}<span>${esc(it.title)}</span></span>`;}).join('')}
      </div></div>`).join('')}</div>
      <div class="glg gantt"><span><i class="ask"></i>Needs your OK</span><span><i class="wait"></i>Waits on you</span><span><i class="ms"></i>Readout</span>${band?'<span><i class="up"></i>Core update: proposals only</span>':''}</div>`; }
  function rmListHTML(M){ return `<div class="rmlist">${arr(M.list).map(x=>`<div class="lg"><div class="mo">${esc(x.month)}</div></div><ul class="rows" style="margin:0">${arr(x.items).map(r=>`<li><span class="t">${esc(r[0])}<small>${esc(r[1])}</small></span><span class="st ${stc(r[2])}">${esc(r[3])}</span></li>`).join('')}</ul>`).join('')}
      ${V.update.active?note(IC.info,'<b>Google’s core update is running.</b> We prepare drafts but don’t change pages until it settles.'):''}</div>`; }
  function scrRoadmap(){ const M=R.roadmap, n=D();
    const waitRows=[]; if(n&&state==='open') waitRows.push(`<li><span class="t">Approve the ${esc(lc(n.name))} draft<small>Recommended next step${V.update.active?'. Nothing goes live during the update':''}</small></span><a class="st acc" href="?s=overview" data-go="overview" style="text-decoration:none">Decide</a></li>`);
    for(const w of arr(M&&M.waiting)) waitRows.push(`<li><span class="t">${esc(w[0])}<small>${esc(w[1])}</small></span><span class="st ${stc(w[2])}">${sti(w[2])}${esc(w[3])}</span></li>`);
    return `<div class="grid">
      ${card('gt','s12','Next eight weeks','',M?'<span class="tag">Updated after each readout</span>':'',M&&M.from&&M.to?ganttHTML(M)+rmListHTML(M):norec('No roadmap recorded yet.'),M?md(M.source):'')}
      ${card('wait','s6','Waiting on you','',`<span class="sub">${waitRows.length} item${waitRows.length===1?'':'s'}</span>`,waitRows.length?`<ul class="rows">${waitRows.join('')}</ul>`:norec('Nothing is waiting on you.'),M?md(M.source):'')}
      ${card('reads','s6','Readouts coming up','','',M&&arr(M.reads).length?`<ul class="rows">${arr(M.reads).map(r=>`<li><span class="dt">${esc(fd(r[0]))}</span><span class="t">${esc(r[1])}<small>${esc(r[2])}</small></span><span class="st">${esc(r[3])}</span></li>`).join('')}</ul>${note(IC.info,md(M.readsNote))}`:norec('No readouts scheduled.'),M?md(M.source):'')}
    </div>`; }

  function scrLog(){
    const F=[['all','All'],['ship','Shipped'],['fix','Fixed'],['meas','Measured'],['learn','Learned'],['sale','Sales'],['you','Your decisions']];
    const all=logRows(), L=all.filter(r=>logF==='all'||r.kind===logF); let mo='';
    const items=L.map(r=>{let h=''; const m=r.date.slice(0,7); if(m!==mo){mo=m; h=`<li class="mo">${MONL[+m.slice(5,7)-1]} ${m.slice(0,4)}</li>`;}
      return h+`<li class="e ${esc(r.kind==='you'?'ship':r.kind)}${r.own&&justActed&&r===all[0]?' new':''}"><span class="dt">${r.date.length===7?MON[+r.date.slice(5,7)-1]:fd(r.date)}</span><span class="dot"></span><span class="t">${r.title}${r.note?`<small>${r.note}</small>`:''}</span><span class="st ${r.own?'acc':''}">${r.label}</span></li>`;}).join('');
    const RS=R.results;
    return `<div class="grid">
      ${card('lgfull','s8','Everything we did','',`<span class="sub">${L.length} of ${all.length}</span>`,all.length?`<div class="fl" role="group" aria-label="Filter">${F.map(f=>`<button type="button" data-lf="${f[0]}" aria-pressed="${logF===f[0]}">${f[1]}</button>`).join('')}</div><ul class="lg">${items}</ul>`:norec('No work log entries yet.'),R.log?md(R.log.source):'')}
      ${card('res','s4 tf','Results we measured','','',RS&&arr(RS.rows).length?`<div class="res">${arr(RS.rows).map(r=>`<div><h4>${esc(r.t)}</h4><div class="fr ${r.text?'tx':'tn'}">${esc(r.from)} ${IC.ar} ${esc(r.to)}${r.unit?` <span>${esc(r.unit)}</span>`:''}</div><p>${esc(r.note||'')}</p></div>`).join('')}</div>${note(IC.info,md(RS.note))}`:norec('No measured results yet.'),RS?md(RS.source):'')}
    </div>`; }

  function gaugeHTML(mini){ const d=sources(); if(!d.length) return norec('No sources connected yet.');
    const per=5, G=d.length, n=G*per, gs=0.8, cx=140, cy=136, r0=86, r1=120; let b=''; const A0=Math.PI-0.1, A1=2*Math.PI+0.1, slots=n-1+(G-1)*gs;
    for(let i=0;i<n;i++){ const si=Math.floor(i/per), st=d[si][3], a=A0+(i+si*gs)/slots*(A1-A0), ca=Math.cos(a), sa=Math.sin(a);
      const fill=st===1?'url(#gon)':st===2?(i%per<3?'url(#gon)':'var(--g-part)'):st===3?'var(--g-part)':'var(--seg-off)';
      b+=`<line class="gb" style="--i:${i}" x1="${(cx+r0*ca).toFixed(1)}" y1="${(cy+r0*sa).toFixed(1)}" x2="${(cx+r1*ca).toFixed(1)}" y2="${(cy+r1*sa).toFixed(1)}" stroke="${fill}" stroke-width="12" stroke-linecap="round"/>`; }
    const auto=d.filter(s=>s[3]===1||s[3]===2).length, tot=d.filter(s=>s[3]===2).length;
    return `<div class="gw"><svg viewBox="0 0 280 156" role="img" aria-label="${auto} of ${G} sources read automatically${tot?`, ${tot} of them only as totals`:''}">${b}</svg><div class="gc"><b class="tn">${auto} of ${G}</b><span>read automatically</span></div></div>
      <ul class="srcs">${d.map(s=>`<li><i class="${s[3]===1?'':s[3]>=2?'p':'o'}"></i>${s[0]}<span>${mini?s[2]:s[4]}</span></li>`).join('')}</ul>`; }
  function coverHTML(){ const CV=R.coverage||{}, f=V.feed;
    const from=CV.from||f.first, to=CV.to||addD(f.last||V.today,14); if(!from) return norec('No dates yet.');
    const CN=Math.max(1,days(from,to)), cd=s=>days(from,s), cp=v=>(Math.max(0,Math.min(CN,v))/CN*100).toFixed(2)+'%';
    const blk=(a,b,c,t)=>`<span class="blk ${c==='c2'||c==='nd'?c:''}" style="left:${cp(cd(a))};width:calc(${cp(cd(b)+1)} - ${cp(cd(a))})" title="${esc(t)}"></span>`;
    const pt=(a,o,t)=>`<span class="pt ${o?'o':''}" style="left:${cp(cd(a))}" title="${esc(t)}"></span>`;
    const cap=(a,t,l)=>`<span class="cap ${l?'l':''}" style="left:${cp(cd(a))}">${esc(t)}</span>`;
    const segs=[]; if(f.first){ let s=f.series, a=s[0].d, p=a; for(let i=1;i<s.length;i++){ if(days(p,s[i].d)>1){ segs.push([a,p]); a=s[i].d; } p=s[i].d; } segs.push([a,p]); }
    let snap=''; segs.forEach((g,i)=>{ snap+=blk(g[0],g[1],'',`${fd(g[0])} – ${fd(g[1])}`); }); f.gaps.forEach(g=>{ snap+=blk(g[0],g[1],'nd','No snapshots'); });
    const bg=biggestGap(); if(bg) snap+=cap(bg[0],`No snapshots ${fd(bg[0])} – ${fd(bg[1])}`,1); else if(f.first) snap+=cap(f.first,`${fd(f.first)} – ${fd(f.last)}${FILL().length?`, ${fillTxt()}`:''}`,1);
    const rows=[];
    if(f.first) rows.push(['Daily snapshots','GA4 and Search Console',snap]);
    for(const r of arr(CV.rows)){ let h=''; for(const b of arr(r.blocks)){ h+=blk(b[0],b[1],b[2],b[3]); if(b[3]) h+=cap(b[0],b[3],1); } for(const p of arr(r.points)){ h+=pt(p[0],p[1],p[2]); h+=cap(p[0],fd(p[0])); } rows.push([esc(r.name),esc(r.sub||''),h]); }
    const sc=[]; let c=pd(from); c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth(),1));
    for(let i=0;i<14;i++){ const s=c.toISOString().slice(0,10), v=cd(s); if(v>=0&&v<=CN) sc.push([v,fd(s)]); c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth()+1,1)); }
    if(!sc.length||sc[0][0]>6) sc.unshift([0,fd(from)]);
    const tdy=cd(V.today);
    return `<div class="gt cv"><div class="scale">${sc.map(s=>`<span class="${s[0]===0?'s0':''}" style="left:${cp(s[0])}${s[0]===0?';transform:none':''}">${s[1]}</span>`).join('')}</div>
      ${rows.map((r,i)=>`<div class="lane"><div class="ln">${r[0]}<small>${r[1]}</small></div><div class="tk">${tdy>=0&&tdy<=CN?`<div class="today" style="left:${cp(tdy)}${i?';top:0':''}">${i===0?'<b>Today</b>':''}</div>`:''}${r[2]}</div></div>`).join('')}</div>`; }
  function scrHealth(){ const S=sources(), g=V.feed.gaps;
    const known=[], lt=late();
    if(lt) known.push(`<li>${IC.al}<span><b>No new run since ${fd(V.feed.generatedAt)}.</b> The collector normally runs every morning. ${ahead()?'Until a new run arrives, click, impression and Analytics totals come straight from Google, and the rest is from the last run.':'Until a new run arrives, every figure here is from the last one.'}</span></li>`);
    known.push(`<li>${IC.al}<span><b>Dates differ by source.</b> Each card names its own window, and we never add figures from different sources together.</span></li>`);
    for(const x of g) known.push(`<li>${IC.al}<span><b>No daily snapshots ${fd(x[0])} – ${fd(x[1])}.</b> Charts show the gap instead of joining the line.</span></li>`);
    if(REB().length) known.push(`<li>${IC.al}<span><b>${rebTxt()} rebuilt later.</b> The daily runs for these days were not saved. The totals were worked out again from Google’s, Bing’s and Analytics’ own history, the same way as a daily run. Page checks and recommendations from those days can’t be recovered.</span></li>`);
    if(DIR().length) known.push(`<li>${IC.al}<span><b>${rTxt(DIR())} read straight from Google.</b> There was no daily run for these days, so the totals come from your own Search Console and Analytics connection. Rankings, page checks and next steps need a daily run.</span></li>`);
    if(V.feed.completed) known.push(`<li>${IC.al}<span><b>${num(V.feed.completed)} daily run${V.feed.completed===1?' was':'s were'} saved before Google had every day.</b> The newest day was counted as zero, so click and impression totals read low. They are shown here in full, from your Google connection.</span></li>`);
    else if(REB().length&&V.kpi.imp.v!=null) known.push(`<li>${IC.al}<span><b>Daily runs often miss Google’s newest day.</b> It is counted as zero, so their 7-day totals read about a seventh low. The rebuilt days have all seven, so they sit a little higher.</span></li>`);
    for(const k of arr(R.known)) known.push(`<li>${IC.al}<span>${md(k)}</span></li>`);
    return `<div class="grid">
      ${card('gauge','s4','Sources','','',gaugeHTML(false),V.feed.generatedAt?`Daily collector run, ${fdy(V.feed.generatedAt)} ${V.feed.generatedAt.slice(11,16)} UTC`:'')}
      ${card('srct','s8 tf','What each source sends','','',S.length?`<div class="tw"><table><thead><tr><th>Source</th><th class="ph-h">What we get</th><th class="ph-h">Last update</th><th>Status</th></tr></thead><tbody>
        ${S.map(s=>`<tr><td>${s[0]}<small class="pq">${s[4]} · ${s[2]}</small></td><td class="ph-h" style="color:var(--ink2)">${s[1]}<br><small style="color:var(--ink3)">${s[4]}</small></td><td class="tn ph-h">${s[2]}</td><td>${s[5]?`<span class="st warn">${IC.al}Late</span>`:`<span class="st ${s[3]===1?'good':s[3]===2?'acc':''}">${s[3]===1?IC.ck+'Read daily':s[3]===2?'Totals only':s[3]===3?'Records only':'Not read'}</span>`}</td></tr>`).join('')}
        </tbody></table></div>`:norec('No sources connected yet.'),'Daily collector, owner records and AI panel log')}
      ${card('cover','s12','Which dates we have','',`<span class="sub">Hatching means no data</span>`,coverHTML(),'Daily collector history and owner records')}
      ${card('known','s8','Known gaps','','',`<ul class="kg">${known.join('')}</ul>`,'Daily collector and owner records')}
      ${card('goog','s4','Google connection','','',googleHTML(),'Read-only')}
      ${card('rules','s12','How figures are shown','','',`<ul class="hl">
        <li><span class="sw hz"></span><span><b>Hatching means no data.</b> Unknown is never shown as zero.</span></li>
        <li><span class="sw" style="background:var(--acc);border-color:transparent"></span><span><b>Counts before percentages</b> while numbers are under 30.</span></li>
        <li><span class="sw" style="background:var(--s-prev);border-color:transparent"></span><span><b>Grey is for comparison:</b> an earlier period, or a place we can’t act on.</span></li>
        <li><span class="sw" style="border-style:dashed"></span><span><b>AI visits are never credited with a sale.</b> We show where a buyer came from, not why they bought.</span></li></ul>`,'')}
    </div>`; }

  function scrBrief(){ const B=R.brief||{}, k=K(), O=R.orders;
    return `<div class="brief"><div class="bh"><a class="btn2" href="?s=overview" data-go="overview">${IC.bk}Back to the owner view</a><span class="chip">Client brief preview</span><button class="btn2" type="button" data-print style="margin-left:auto">${IC.prt}Print or save as PDF</button></div>
      <article class="letter"><div class="lh"><svg viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="2" width="24" height="24" rx="6" fill="#fbbf24"/><polyline points="7,19 12,14 16,16 21,9" fill="none" stroke="#7c3aed" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>OptimisedWebsite · for ${esc(V.property.name)} · ${fdy(V.today)}</div>
        <h2>${B.title?md(B.title):'Your month in one minute'}</h2><p class="sub">Your month in one minute.</p>
        ${arr(B.points).length?`<ol>${arr(B.points).map(p=>`<li><span>${md(p)}</span></li>`).join('')}</ol>`:''}
        <div class="btiles"><div><b class="tn">${num(k.clk.v!=null?k.clk.v:k.wk.last7)}</b><span>search clicks, ${k.clk.v!=null||k.wk.last7==null?28:7} days</span></div><div><b class="tn">${num(k.ai.v)}</b><span>AI visits, 28 days</span></div>${O?`<div><b class="tn">${num(O.count)}</b><span>orders, ${num(O.verified)} verified</span></div>`:`<div><b class="tn">${num(k.org.v)}</b><span>visits from Google, 28 days</span></div>`}</div>
        ${D()?`<h3 class="sec">One decision for you</h3>${nextHTML()}`:''}
        ${arr(B.coming).length?`<h3 class="sec">Coming up</h3><ul class="nx">${arr(B.coming).map(c=>`<li><b>${esc(c[0])}</b>${md(c[1])}</li>`).join('')}</ul>`:''}
        <p class="foot">Figures come from Google Analytics, Search Console${R.orders?', Stripe':''}${R.panel?' and our AI answer panel':''}, each with its own dates. Numbers are small, so we show counts and say when something could be chance.</p></article></div>`; }

  /* ================= trend chart ================= */
  function niceStep(v){const p=Math.pow(10,Math.floor(Math.log10(v))),n=v/p;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*p;}
  function mono(pts){ const n=pts.length, dx=[], m=[], t=[]; let i; if(n<2) return '';
    for(i=0;i<n-1;i++){dx[i]=pts[i+1][0]-pts[i][0]; m[i]=(pts[i+1][1]-pts[i][1])/dx[i];}
    t[0]=m[0]; t[n-1]=m[n-2]; for(i=1;i<n-1;i++) t[i]=(m[i-1]*m[i]<=0)?0:(m[i-1]+m[i])/2;
    for(i=0;i<n-1;i++){ if(m[i]===0){t[i]=0;t[i+1]=0;continue;} const a=t[i]/m[i], b=t[i+1]/m[i], h=a*a+b*b; if(h>9){const s=3/Math.sqrt(h); t[i]=s*a*m[i]; t[i+1]=s*b*m[i];} }
    let d=`M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for(i=0;i<n-1;i++){ const h=dx[i]/3; d+=`C${(pts[i][0]+h).toFixed(1)},${(pts[i][1]+h*t[i]).toFixed(1)} ${(pts[i+1][0]-h).toFixed(1)},${(pts[i+1][1]-h*t[i+1]).toFixed(1)} ${pts[i+1][0].toFixed(1)},${pts[i+1][1].toFixed(1)}`; }
    return d; }
  function drawTrend(){ const cb=$('chbody'); if(!cb) return; const M=MET[metric]; cb.innerHTML=''; const W=cb.clientWidth, H=cb.clientHeight; if(!W) return; lastW=W;
    $('ch-t').textContent=M.per; const lg=$('lgd'), sr=$('chsrc');
    document.querySelectorAll('#trend [data-tv]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.tv==='1')===tableOn)));
    if(metric==='ord'){ lg.innerHTML=''; const O=R.orders; sr.innerHTML=O?md(O.source):'';
      cb.innerHTML=O?`<div class="empty"><div><b>${num(O.count)} order${O.count===1?'':'s'} in ${esc(O.window)}${O.verified!=null?`, ${num(O.verified)} verified`:''}</b><div class="rcpt">${arr(O.list).slice(0,2).map(o=>`<span>${o.status==='good'?IC.ck:IC.q}<b>${esc(o.date)}</b> ${esc(o.title)}</span>`).join('')}</div><p>Too few to chart or to show a rate. The Orders page has the detail.</p><a class="btn2" href="?s=orders" data-go="orders">Open Orders${IC.ar}</a></div></div>`:`<div class="empty"><div><b>No order records yet</b><p>Orders are not read automatically. Nothing is shown as zero.</p></div></div>`; return; }
    const F=V.feed, T0=F.first; if(!T0){ lg.innerHTML=''; sr.textContent=''; cb.innerHTML='<div class="empty"><div><b>No collector runs yet</b><p>The chart fills in as daily runs arrive.</p></div></div>'; return; }
    const N=Math.max(1,days(T0,F.last)), idx=s=>days(T0,s), dd=i=>fd(addD(T0,i));
    const SN=F.series.map(p=>({i:idx(p.d),clk:p.clk,ai:p.ai,imp:p.imp,org:p.org,rb:fillOf(p.d)})).filter(s=>s[metric]!=null), SNI={}; SN.forEach(s=>SNI[s.i]=s);
    const GP=F.gaps.map(g=>[idx(g[0]),idx(g[1]),g]);
    sr.textContent=`${M.src} · daily collector runs · each point is the ${M.w}-day total as of that day${SN.some(s=>s.rb)?` · ${fillTxt()}`:''}`;
    if(tableOn){ lg.innerHTML='';
      const rows=[]; const rev=SN.slice().reverse(); rev.forEach((s,k)=>{ rows.push(`<tr><td>${dd(s.i)}</td><td class="l">${M.w} days${s.rb?', '+s.rb:''}</td><td class="tn">${num(s[metric])}</td></tr>`); const nx=rev[k+1]; if(nx){ const g=GP.find(g=>g[1]<s.i&&g[0]>nx.i); if(g) rows.push(`<tr><td class="nd">${fd(g[2][0])} – ${fd(g[2][1])}</td><td class="l nd">No snapshots</td><td class="nd">—</td></tr>`); } });
      cb.innerHTML=`<div class="tblw"><table><thead><tr><th>Run</th><th class="l">Window</th><th>${M.label}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`; return; }
    if(!SN.length){ lg.innerHTML=''; cb.innerHTML='<div class="empty"><div><b>No figures for this yet</b><p>Nothing is shown as zero.</p></div></div>'; return; }
    lg.innerHTML=`<span><i></i>${M.w}-day total</span>${GP.length?'<span><i class="hzs"></i>No snapshots</span>':''}${SN.some(s=>s.rb)?`<span><i class="rb"></i>${!DIR().length?'Rebuilt later':!REB().length?'Straight from Google':'Filled in later'}</span>`:''}${arr(R.events).length?'<span><i class="rg"></i>Work we did</span>':''}`;
    const ph=W<520, L=ph?36:46, Rr=12, T=ph?62:54, B=H-(ph?52:58), lane=B+18, x=i=>L+i*(W-L-Rr)/N;
    const vals=SN.map(s=>s[metric]), top=Math.max(1,...vals)*1.06, st=niceStep(top/4), mx=st*Math.ceil(top/st), y=v=>B-(v/mx)*(B-T);
    const fm=v=>v>=1000?(v/1000)+'k':String(v);
    const grid=Array.from({length:Math.round(mx/st)+1},(_,k)=>st*k).map(v=>`<line x1="${L}" x2="${W-Rr}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--s-grid)"/><text class="ax tn" x="${L-9}" y="${y(v)+4}" text-anchor="end">${fm(v)}</text>`).join('');
    // Segments break at any missing day: no line is drawn across days without a run.
    const segs=[]; let cur=[]; SN.forEach((s,k)=>{ if(k&&s.i-SN[k-1].i>1){ segs.push(cur); cur=[]; } cur.push([x(s.i),y(s[metric])]); }); if(cur.length) segs.push(cur);
    const ar=(l,s)=>l+`L${s[s.length-1][0]},${B}L${s[0][0]},${B}Z`;
    const gapsSvg=GP.map(g=>{ const gx0=x(g[0]-.5), gx1=x(g[1]+.5), wide=gx1-gx0>90; return `<rect x="${gx0}" y="${T-24}" width="${Math.max(2,gx1-gx0)}" height="${B-T+24}" rx="${wide?12:3}" fill="url(#hatch)" style="opacity:.7;stroke:var(--line2)"/>${wide?`<text x="${(gx0+gx1)/2}" y="${T-4}" text-anchor="middle" style="fill:var(--ink2);font-size:12.5px;font-weight:550">No snapshots</text><text x="${(gx0+gx1)/2}" y="${T+12}" text-anchor="middle" class="ax">${fd(g[2][0])} – ${fd(g[2][1])}</text>`:''}`; }).join('');
    const ticks=[[0,dd(0)]]; { let c=pd(T0); c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth(),1)); for(let k=0;k<24;k++){ for(const dday of (ph?[1]:[1,15])){ const s=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth(),dday)).toISOString().slice(0,10), v=idx(s); if(v>(ph?8:4)&&v<N-(ph?8:4)) ticks.push([v,fd(s)]); } c=new Date(Date.UTC(c.getUTCFullYear(),c.getUTCMonth()+1,1)); } ticks.push([N,dd(N)]); }
    const minGap=ph?44:58, kept=[]; for(const t of ticks){ const px=x(t[0]); if(t[0]===N){ while(kept.length>1&&x(N)-x(kept[kept.length-1][0])<minGap) kept.pop(); kept.push(t); } else if(!kept.length||px-x(kept[kept.length-1][0])>=minGap) kept.push(t); }
    const xl=kept.map(t=>`<text class="ax tn xl" data-i="${t[0]}" x="${x(t[0])}" y="${B+44}" text-anchor="${t[0]===0?'start':t[0]===N?'end':'middle'}">${t[1]}</text>`).join('');
    const EV=arr(R.events).map(e=>[idx(e[0]),String(e[1])]).filter(e=>e[0]>=0&&e[0]<=N);
    const ev=EV.map((e,k)=>`<circle class="evd" data-k="${k}" cx="${x(e[0])}" cy="${lane}" r="${ph?4:4.5}" style="fill:var(--card);stroke:var(--ink2);stroke-width:2"><title>${dd(e[0])}: ${esc(e[1])}</title></circle>`).join('');
    const bg=biggestGap();
    cb.innerHTML=`<svg width="${W}" height="${H}" role="img" aria-label="${M.per}, ${dd(0)} to ${dd(N)}, from daily runs${bg?`, with no snapshots from ${fd(bg[0])} to ${fd(bg[1])}`:''}. Latest ${num(vals[vals.length-1])}. Table view available.">
      ${grid}${ph?'':`<text class="ax" x="4" y="${T-30}">${M.unit}, ${M.w}-day total</text>`}
      ${gapsSvg}${FILL().map(r=>{ const a=Math.max(x(0),x(idx(r[0])-.5)), z=Math.min(x(N),x(idx(r[1])+.5)); return `<rect x="${a}" y="${B+3}" width="${Math.max(2,z-a)}" height="4" rx="2" style="fill:var(--ink3)"><title>${rTxt([r])}: ${r[2]}</title></rect>`; }).join('')}<g id="cap"></g>
      ${segs.map(s=>{ if(s.length<2) return `<circle cx="${s[0][0]}" cy="${s[0][1]}" r="3.5" style="fill:var(--s-cur)"/>`; const l=mono(s); return `<path d="${ar(l,s)}" fill="url(#areac)"/><path d="${ar(l,s)}" fill="url(#dotc)" style="opacity:var(--dotop)"/><path d="${ar(l,s)}" fill="url(#fade)"/>
        <path class="line-glow" d="${l}" fill="none" filter="url(#blur)" style="stroke:var(--s-cur);stroke-width:6;opacity:var(--glow)"/>
        <path class="line-main" d="${l}" fill="none" style="stroke:var(--s-cur);stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round"/>`; }).join('')}
      ${EV.length?`<line x1="${x(0)}" x2="${x(N)}" y1="${lane}" y2="${lane}" style="stroke:var(--line2);stroke-dasharray:2 4"/>${ev}`:''}
      <g id="xlab">${xl}</g><g id="hl"></g>
      <rect id="hit" x="${L}" y="${T-30}" width="${W-L-Rr}" height="${lane-T+40}" fill="transparent"/>
    </svg><div class="tip" id="tip"></div>`;
    cb.querySelectorAll('.line-main').forEach(p=>p.getTotalLength&&p.style.setProperty('--len',p.getTotalLength()+'px'));
    const tip=$('tip'), capG=$('cap'), hl=$('hl'), U=M.unit;
    function place(tx,ty,w){ if(ph){ tip.classList.add('rd'); tip.style.left='0px'; tip.style.top='0px'; return; }
      const tw=tip.offsetWidth/2, th=tip.offsetHeight; let lx=Math.max(tw,Math.min(W-tw,tx)), ly=ty-w/2-14;
      if(ly-th<0){ ly=ty+th/2; if(tx+30+2*tw<=W) lx=tx+30+tw; else if(tx-30-2*tw>=0) lx=tx-30-tw; else ly=ty+w/2+14+th; }
      tip.style.left=lx+'px'; tip.style.top=ly+'px'; }
    function show(i){ i=Math.max(0,Math.min(N,i)); const s=SNI[i], tx=x(i), w=ph?18:24, e=EV.find(v=>v[0]===i);
      document.querySelectorAll('#xlab .xl').forEach(t=>t.style.opacity=Math.abs(+t.dataset.i-i)<(ph?7:4)?0:1);
      hl.innerHTML=`<text class="ax on tn" x="${tx}" y="${B+44}" text-anchor="${i>N-4?'end':i<4?'start':'middle'}">${dd(i)}</text>`;
      if(!s){ capG.innerHTML=''; tip.innerHTML=`<b>No snapshot</b><span>${dd(i)}</span>${e?`<span class="mk">Work log: ${esc(e[1])}</span>`:''}`; place(tx,T+60,0); return; }
      const ty=y(s[metric]);
      capG.innerHTML=`<rect x="${tx-w/2}" y="${ty-w/2-6}" width="${w}" height="${B-ty+w/2+6}" rx="${w/2}" fill="url(#cap)" style="stroke:var(--line2)"/>`;
      hl.innerHTML+=`<circle cx="${tx}" cy="${ty}" r="5.5" style="fill:var(--s-dot);stroke:var(--s-cur);stroke-width:2.5"/>`;
      tip.innerHTML=`<b>${num(s[metric])} ${U}</b><span>${M.w} days, as of ${dd(i)}${s.rb?', '+s.rb:''}</span>${e?`<span class="mk">Work log: ${esc(e[1])}</span>`:''}`;
      place(tx,ty,w); }
    const hit=$('hit'), lastI=SN[SN.length-1].i;
    const near=ev=>{const b=hit.getBoundingClientRect(), px=(ev.clientX-b.left)/(b.width||1)*(W-L-Rr); return Math.round(px/((W-L-Rr)/N));};
    hit.addEventListener('mousemove',ev=>show(near(ev)));
    hit.addEventListener('mouseleave',()=>show(lastI));
    hit.addEventListener('click',ev=>show(near(ev)));
    const hv=q.get('hover'); show(hv!=null&&!isNaN(+hv)?+hv:lastI);
  }

  /* ================= scatter ================= */
  function drawScat(){ const cb=$('scbody'); if(!cb||!R.pages) return; cb.innerHTML=''; const W=cb.clientWidth, H=cb.clientHeight; if(!W) return;
    const PG=arr(R.pages.rows), lab=R.pages.labels||{}, phl=arr(R.pages.phoneLabels);
    const ph=W<520, L=ph?40:52, Rr=14, T=34, B=H-38, cl=p=>Math.max(1,Math.min(80,p)), x=p=>L+(Math.sqrt(cl(p))-1)/(Math.sqrt(80)-1)*(W-L-Rr);
    const top=Math.max(10,...PG.map(p=>p[1]))*1.08, st=niceStep(top/4), mx=st*Math.ceil(top/st), y=v=>B-v/mx*(B-T);
    const yt=Array.from({length:Math.round(mx/st)+1},(_,k)=>st*k).map(v=>`<line x1="${L}" x2="${W-Rr}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--s-grid)"/><text class="ax tn" x="${L-9}" y="${y(v)+4}" text-anchor="end">${v>=1000?(v/1000)+'k':v}</text>`).join('');
    const xt=(ph?[1,10,20,40,80]:[1,5,10,20,30,40,60,80]).map(p=>`<text class="ax tn" x="${x(p)}" y="${B+20}" text-anchor="middle">${p}</text>`).join('')+`<text class="ax" x="${W-Rr}" y="${B+34}" text-anchor="end">Average position, 1 is the top (axis stretched near the top)</text>`;
    const dots=PG.map((p,k)=>[p,k]).sort((a,b)=>b[0][2]-a[0][2]).map(([p,k])=>{const near=p[3]<=20, r=(ph?3.5:4.5)+Math.sqrt(p[2])*(ph?1.8:2.3);
      return `<circle class="sd" cx="${x(p[3]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${r.toFixed(1)}" data-p="${k}" style="${near?'fill:var(--s-cur);fill-opacity:.85;stroke:var(--card);stroke-width:2':'fill:var(--card);stroke:var(--ink3);stroke-width:1.6'}"/>`;}).join('');
    const labels=PG.filter(p=>lab[p[0]]&&!(ph&&!phl.includes(p[0]))).map(p=>{const o=lab[p[0]];return `<text class="scl" x="${x(p[3])+Number(o[0])}" y="${y(p[1])+Number(o[1])}" text-anchor="${esc(o[2])}">${esc(p[0])}</text>`;}).join('');
    const close=PG.filter(p=>p[3]>10&&p[3]<=20).length;
    cb.innerHTML=`<svg width="${W}" height="${H}" role="img" aria-label="${PG.length} pages by average position and impressions, ${esc(R.pages.window||'')}. ${close} pages sit between positions 11 and 20.">
      <rect x="${x(1)}" y="${T-22}" width="${x(10.5)-x(1)}" height="${B-T+22}" style="fill:var(--band)" rx="8"/>
      <rect x="${x(10.5)}" y="${T-22}" width="${x(20.5)-x(10.5)}" height="${B-T+22}" style="fill:var(--band);stroke:var(--acc-line);stroke-dasharray:3 4" rx="8"/>
      <text class="scz" x="${(x(1)+x(10.5))/2}" y="${T-8}" text-anchor="middle">Page 1</text>
      <text class="scz" x="${(x(10.5)+x(20.5))/2}" y="${T-8}" text-anchor="middle" style="fill:var(--ink)">${ph?'Close':'Close to page 1'}</text>
      ${yt}${xt}${dots}${labels}</svg><div class="tip" id="stip" style="opacity:0"></div>`;
    const tip=$('stip');
    cb.querySelectorAll('.sd').forEach(c=>{ const p=PG[+c.dataset.p];
      const on=()=>{ tip.innerHTML=`<b>${esc(p[0])}</b><span>${num(p[1])} impressions · ${num(p[2])} click${p[2]===1?'':'s'} · position ${posf(p[3])}</span>`; tip.style.opacity=1; const cx=+c.getAttribute('cx'), cy=+c.getAttribute('cy'); const tw=tip.offsetWidth/2; tip.style.left=Math.max(tw,Math.min(W-tw,cx))+'px'; tip.style.top=(cy-14)+'px'; };
      c.addEventListener('mouseenter',on); c.addEventListener('click',on); c.addEventListener('mouseleave',()=>tip.style.opacity=0); });
  }

  /* ================= plan, log, decision ================= */
  function drawPlan(anim){ const plan=$('plan'); if(!plan) return; const prev={}; if(anim) plan.querySelectorAll('li').forEach(li=>prev[li.dataset.k]=li.getBoundingClientRect().top);
    const P=arr(R.plan&&R.plan.rows).map(r=>[esc(r[1]),esc(r[2]),r[3],esc(r[4]),esc(r[0]),esc(r[5])]);
    let rows=P.slice(); const n=D();
    if(n){ const x=decText(), at=n.stateAt||new Date().toISOString();
      const A={approved:[x.plan,'Approved '+fd(at),'ok','Approved'],held:[x.plan,'We ask again after the next readout','hold','Not now'],open:[x.plan,n.basedOn?`Suggested by the ${fd(n.basedOn)} data`:'Suggested by the latest data','ask','Needs your OK']}[state];
      const item=[A[0],A[1],A[2],A[3],'gap','Us'], slot=Math.min(P.length,Math.max(0,Number(R.plan&&R.plan.slot)||1));
      if(state==='held') rows.push(item); else rows.splice(slot,0,item); }
    if(!rows.length){ plan.innerHTML=`<li>${norec('No plan recorded yet.')}</li>`; return; }
    plan.innerHTML=rows.map((r,i)=>`<li data-k="${r[4]}" class="${r[4]==='gap'?'cur':''}"><span class="i">${i+1}</span><span class="t">${r[0]}<small>${r[1]}</small></span><span class="who">${r[5]}</span><span class="st ${stc(r[2])}">${sti(r[2])}${r[3]}</span></li>`).join('');
    if(!anim||still) return;
    plan.querySelectorAll('li').forEach(li=>{ const p=prev[li.dataset.k]; if(p==null) return; const dy=p-li.getBoundingClientRect().top; if(Math.abs(dy)<1) return;
      li.style.zIndex=li.dataset.k==='gap'?2:1; li.style.transition='none'; li.style.transform=`translateY(${dy}px)`;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{ li.style.transition='transform .6s cubic-bezier(.2,.7,.2,1)'; li.style.transform=''; })); });
  }
  function paintState(anim){ const nx=$('next'), n=D();
    if(nx&&n){ nx.dataset.s=state; $('nx-st').innerHTML=state==='approved'?IC.ck+'Approved':state==='held'?'Not now':IC.cl+'Needs your OK';
      const at=n.stateAt?fd(n.stateAt):'today', upd=V.update.active?' Nothing goes live during the update.':'';
      $('donetxt').textContent=state==='approved'?`Approved ${at}. We prepare the draft, and you see it before anything goes live.${upd}`:state==='held'?`Not now (${at}). We’ll ask again after the next readout.`:''; }
    drawPlan(anim);
    const lg=$('log'); if(lg){ const L=logRows().slice(0,5);
      lg.innerHTML=L.length?L.map((r,k)=>`<li class="${r.own&&justActed&&k===0?'new':''}"><span class="dt">${r.date.length===7?MON[+r.date.slice(5,7)-1]:fd(r.date)}</span><span class="t">${r.title}</span><span class="st ${r.own?'acc':''}">${r.label}</span></li>`).join(''):`<li>${norec('No work log entries yet.')}</li>`; }
    document.querySelectorAll('[data-navbdg]').forEach(e=>e.hidden=!(n&&state==='open'));
    const lede=document.querySelector('.head .lede'); if(lede&&scr==='overview') lede.innerHTML=headOverview(); }
  async function act(action){ const n=D(); if(!n||busy) return; busy=true;
    const prevState=state, prevAt=n.stateAt, prevEvents=V.events.slice();
    state=action==='approve'?'approved':action==='hold'?'held':'open'; n.stateAt=new Date().toISOString(); justActed=true;
    V.events.push({key:n.key,action,at:n.stateAt}); paintState(true);
    try{ const r=await fetch('/portal/api/decision',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({p:V.property.id,key:n.key,rev:n.rev,action})});
      if(r.status===401){ location.href='/portal/login'; return; }
      const j=await r.json(); if(!r.ok) throw new Error(j.error||'failed'); n.stateAt=j.at; V.events[V.events.length-1].at=j.at; n.state=j.state;
      toast(action==='approve'?'Approved and saved.':action==='hold'?'Saved: not now.':'Undone and saved.');
    }catch(e){ state=prevState; n.stateAt=prevAt; V.events=prevEvents; justActed=false; paintState(true); toast(e.message==='stale_decision'?'The figures changed since this loaded. Reload to see the latest step.':'Could not save. Check your connection and try again.'); }
    finally{ busy=false; } }

  /* ================= screen switching ================= */
  const RENDER={overview:scrOverview,search:scrSearch,ai:scrAi,orders:scrOrders,roadmap:scrRoadmap,log:scrLog,health:scrHealth,brief:scrBrief};
  function drawTabs(){ $('tabs').innerHTML=TABS.map(t=>`<a href="?s=${t[0]}" data-go="${t[0]}" class="${t[0]===scr?'on':''}" ${t[0]===scr?'aria-current="page"':''}>${t[2]}${t[1]}${t[0]==='roadmap'?`<span class="bdg" data-navbdg title="1 decision waiting" ${D()&&state==='open'?'':'hidden'}>1</span>`:''}</a>`).join(''); }
  function countUp(){ if(still) return; document.querySelectorAll('#screen [data-n]').forEach(el=>{ const n=+el.dataset.n, dec=+el.dataset.dec, pre=el.dataset.pre, t0=performance.now(); if(isNaN(n)) return;
      const f=v=>pre+(dec?v.toFixed(dec):num(v)); (function tick(t){ const p=Math.min(1,(t-t0)/1000), e=1-Math.pow(1-p,3); el.textContent=f(n*e); if(p<1) requestAnimationFrame(tick); })(t0); }); }
  function setScreen(s,first){ scr=s; drawTabs(); const el=$('screen');
    if(!first&&!still){ app.classList.remove('intro'); void app.offsetWidth; app.classList.add('intro'); }
    el.innerHTML=(s==='brief'?'':headHTML(s))+RENDER[s]();
    paintState(false); lastW=0; drawTrend(); drawScat(); countUp();
    const on=document.querySelector('.tabs a.on'), tb=$('tabs'); if(on&&tb.scrollWidth>tb.clientWidth) tb.scrollLeft=Math.max(0,on.offsetLeft-tb.offsetWidth/2+on.offsetWidth/2);
    if(!first){ const u=new URL(location.href); u.searchParams.set('s',s); history.replaceState(null,'',u); window.scrollTo({top:0}); } }

  app.addEventListener('click',e=>{ const t=e.target.closest('[data-go],[data-act],[data-m],[data-tv],[data-lf],[data-more],[data-print]'); if(!t||!V) return;
    if(t.dataset.go){ e.preventDefault(); setScreen(t.dataset.go); return; }
    if(t.dataset.act){ act(t.dataset.act); return; }
    if(t.dataset.m){ metric=t.dataset.m; tableOn=false; document.querySelectorAll('.kpi[data-m]').forEach(o=>o.setAttribute('aria-pressed',String(o===t))); app.classList.remove('intro'); lastW=0; drawTrend(); return; }
    if(t.dataset.tv){ tableOn=t.dataset.tv==='1'; app.classList.remove('intro'); drawTrend(); return; }
    if(t.dataset.lf){ logF=t.dataset.lf; app.classList.remove('intro'); setScreen('log'); app.classList.remove('intro'); return; }
    if(t.hasAttribute('data-print')){ window.print(); return; }
    if(t.hasAttribute('data-more')){ gapsAll=!gapsAll; app.classList.remove('intro'); const y=scrollY; setScreen('search'); app.classList.remove('intro'); window.scrollTo({top:y}); }
  });

  /* ================= theme, account ================= */
  function setTheme(t){ theme=t; body.classList.toggle('t-white',t==='white'); body.classList.toggle('t-black',t==='black'); try{localStorage.setItem('owp-theme',t);}catch(e){}
    $('thbtn').setAttribute('aria-label',t==='white'?'Switch to the black theme':'Switch to the white theme'); }
  $('thbtn').onclick=()=>setTheme(theme==='white'?'black':'white');
  const av=$('avbtn'), menu=$('acct');
  av.onclick=e=>{ e.stopPropagation(); menu.hidden=!menu.hidden; av.setAttribute('aria-expanded',String(!menu.hidden)); };
  document.addEventListener('click',e=>{ if(!menu.hidden&&!menu.contains(e.target)){ menu.hidden=true; av.setAttribute('aria-expanded','false'); } });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!menu.hidden){ menu.hidden=true; av.setAttribute('aria-expanded','false'); av.focus(); } });
  new ResizeObserver(()=>{ if(!ready) return; const c=$('chbody'); if(c&&Math.abs(c.clientWidth-lastW)>2) drawTrend(); drawScat(); }).observe($('screen'));
  setTheme(theme);

  /* ================= load ================= */
  function fail(msg){ $('screen').innerHTML=`<div class="loading"><b>${esc(msg)}</b><br><button class="btn2" type="button" id="retry">Try again</button></div>`; $('retry').onclick=load; }
  const store=(k,v)=>{ try{ if(v==null) localStorage.removeItem(k); else localStorage.setItem(k,v); }catch(e){} };
  const stored=k=>{ try{ return localStorage.getItem(k); }catch(e){ return null; } };
  // Asks for a fresh read from Google at most once an hour, in the background. The screen is redrawn only if something new came in.
  async function readGoogle(){ if(!V.google||!V.google.due) return; const id=V.property.id;
    try{ const r=await fetch('/portal/api/google',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({p:id})}); const j=await r.json(); if(!r.ok) return;
      const was=k=>(arr(V.google.sources).find(x=>x.source===k)||{}).error||null, news=['gsc','ga4'].some(k=>j[k]&&(j[k].error||null)!==was(k)); if(!j.changed&&!news) return;
      const d=await fetch('/portal/api/data?p='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'}); if(!d.ok) return; const n=await d.json();
      if(busy||n.property.id!==V.property.id) return; V=n; R=(n.records&&typeof n.records==='object')?n.records:{}; state=n.decision?n.decision.state:'open';
      app.classList.remove('intro'); const y=scrollY; setScreen(scr,true); app.classList.remove('intro'); scrollTo({top:y}); }catch(e){} }
  async function load(){ $('screen').innerHTML='<p class="loading">Loading the latest figures…</p>';
    try{ const fromUrl=q.get('p'), p=fromUrl||stored('owp-p'); const r=await fetch('/portal/api/data'+(p?'?p='+encodeURIComponent(p):''),{credentials:'same-origin',cache:'no-store'});
      if(r.status===401){ location.href='/portal/login'; return; }
      if(!r.ok) await r.text().catch(()=>'');
      if(r.status===404&&p&&!fromUrl){ store('owp-p',null); load(); return; }
      if(!r.ok){ fail(r.status===404?'That site is not in the portal.':'The figures could not be loaded.'); return; }
      const j=await r.json();
      if(j.empty){ $('propn').textContent='No sites yet'; $('screen').innerHTML='<div class="loading"><b>No sites have data yet.</b><br>The first daily run will appear here.</div>'; return; }
      V=j; R=(j.records&&typeof j.records==='object')?j.records:{}; state=j.decision?j.decision.state:'open';
      const cw=j.feed&&j.feed.clkWin===7?7:28; MET.clk.w=cw; MET.clk.per=`Search clicks, rolling ${cw} days`;
      if(metric==='ord'&&!R.orders) metric='clk';
      store('owp-p',j.property.id);
      const many=Array.isArray(j.properties)&&j.properties.length>1;
      $('propn').textContent=j.property.name; $('propi').textContent=j.property.initials;
      $('propd').textContent=j.property.name!==j.property.id?j.property.id:many?`${j.properties.length} sites`:'';
      if(many&&!$('psel')){ const pr=$('prop'), sel=document.createElement('select'); sel.id='psel'; sel.setAttribute('aria-label',`Site: ${j.property.id}. Choose another site`);
        sel.innerHTML=j.properties.map(x=>`<option value="${esc(x.id)}" ${x.id===j.property.id?'selected':''}>${esc(x.id)}</option>`).join('');
        sel.onchange=()=>{ const u=new URL(location.href); u.searchParams.set('p',sel.value); location.href=u; };
        pr.classList.add('pick'); pr.insertAdjacentHTML('beforeend',svg('<path d="m7 10 5 5 5-5"/>',2).replace('<svg','<svg class="chev"')); pr.appendChild(sel); }
      document.title=`${j.property.name} · Growth portal · OptimisedWebsite`;
      setScreen(scr,true); ready=true; readGoogle();
      if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ lastW=0; drawTrend(); drawScat(); });
    }catch(e){ fail('The figures could not be loaded.'); } }
  load();
})();
