const $=id=>document.getElementById(id);
const VER='β0.42 (2026-12-22)';$('ver').textContent=VER;if($('sv'))$('sv').textContent=VER; // バージョン表示はここだけ直す(ロゴ横・オープニング画面の両方に反映)
const KX=111320*Math.cos(43.22*Math.PI/180),KY=110540,X=o=>(o-141.78)*KX,Y=a=>(a-43.22)*KY;
const JSZIP_URL='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';

/* ===== ダイヤ(β0.36) =====
   コースごとの時刻は2組: 規定(公式・変更不可。調書から自動で出す)と運行(変更可)。どちらを使うかは設定タブで選ぶ(最初は規定)。
   業務の時刻は、事務所を出る〜着く時刻(朝・夕の車両整備30分ずつは除く)。開始はどちらも9:00。
   終わり: 規定=公式の終業−30分、運行=公式の終業−45分(実際は15分早く着く)。
   昼休憩: 規定12:15〜13:00、運行12:00〜13:00。業務の時間に収まらないときは「なし」。
   冬Dは、規定は事務所で昼休憩(コースは12:15着)、運行は昼休憩を取らずに12:00着。
   昼の地点(昼ナビ開始地点)の初期値は持たない(コースの設定で選ぶ) */
const OFFI={A:['17:00','14:45'],B:['17:15','15:15'],C:['17:15','15:00'],D:['16:30','13:30']},MOKU_END='15:15',ST0='09:00'; // 公式の終業[夏,冬]・目的別
const CFG_V=3; // 初期値の版。数字を上げると、更新後に一度だけ全コースの設定を初期値に置き換える
const tAdd=(t,m)=>{const v=hm(t)/60+m;return f2(Math.floor(v/60))+':'+f2(v%60)};
function diaDef(src,name,kd){const m=/^course_([A-Za-z0-9]+)_(summer|winter)$/i.exec(src||''),L=m&&m[1].toUpperCase(),win=!!(m&&/winter/i.test(m[2]));
 const off=L&&OFFI[L]?OFFI[L][win?1:0]:(/目的/.test((name||'')+(src||''))?MOKU_END:null);if(!off)return{st:ST0,en:'',ls:'',le:''};
 if(L==='D'&&win)return{st:ST0,en:kd==='k'?'12:15':'12:00',ls:'',le:''};
 const en=tAdd(off,kd==='k'?-30:-45),ls=kd==='k'?'12:15':'12:00',le='13:00';
 return hm(ls)>=hm(ST0)&&hm(le)<=hm(en)?{st:ST0,en,ls,le}:{st:ST0,en,ls:'',le:''}}
const diaK=()=>LS.get('cn_dia')==='u'?'u':'k'; // k=規定 u=運行
function curDia(){const c=curC();if(!c)return null;return diaK()==='k'?diaDef(c.src,c.name,'k'):(c.cfg&&c.cfg.u)||diaDef(c.src,c.name,'u')}
const COUNT_CL=[1,2,5];  // 通過回数を数える線の区分
const REST_R=80;         // 昼休み地点の通過判定の範囲(m)。橋は名前で自動的に広げる(下の rMul)
const WP_R=100,WP_FAR=300; // 次のポイント: 線から100m以内を通過とみなす/通らない点は300m以内なら最寄りに置く
const GUARD=3000;        // 休憩明けは、休憩前の位置から前後この距離(m)だけを探す
const JUMP=400,JOK=150;  // 今の位置からこれ(m)より遠い所へコース上の位置が飛ぶときは、その線に沿ってJOK(m)走り続けたときだけ認める(寄り道・交差での飛びを防ぐ)
const TURN_NEAR=80;      // 次の曲がりの四角を黄色にする距離(m)
const REST_BACK=300;     // 休憩は、始めた位置の前後この距離(m)のコースに戻ったときだけ自動で終わる(β0.27)
const LUN_PRE=40*60,LUN_MIN=40*60000,LUN_SHOW=30*60; // 昼の時間帯とみなす前倒し(秒)/昼休みとみなす休憩の長さ(ミリ秒)/昼休憩目安を出し始める時間(秒)
const BACK_MS=20000;
const AHEAD=1000,CHEV=80,TURN_SHOW=1500; // 強調する先の距離/向きの印の間隔/曲がりの矢印を地図に出す距離(m)     // 地図を指で動かしたあと、自動で現在地に戻るまでの時間
const RMIN=50,RMAX=51200;// 地図の表示半径(m)の範囲
/* 橋・樋門の色分け(名前に「樋門」→樋門、「橋」→橋)。コースから外れた点は同じ色を薄く小さく描く */
const COL={gate:'#f59e0b',bridge:'#8b5cf6',other:'#6b7280',pin:'#e11d48'};
/* 線の色(基準色): ①巡視10 赤 ②巡視20 黄 ③移動30 青 ④移動40 紫 ⑤徒歩2 緑 */
const LCOL={1:'#ff0000',2:'#c8c800',3:'#0000ff',4:'#aa0075',5:'#00d000',0:'#0b57d0'};
const ME_COL='#1e3a8a'; // 現在地の矢印(赤い線と区別するため濃い紺)
const MAIL=['kawapatoapp','gmail.com']; // お問い合わせ先(HTMLには書かず、使うときに組み立てる)
const typeOf=n=>/樋門/.test(n)?'gate':/橋/.test(n)?'bridge':'other',TYN={gate:'樋門',bridge:'橋',other:'その他',pin:'地図で選んだ地点'};
/* 大橋案: 大きい橋はポイントが線から離れていることがあるので、通過の判定範囲を名前で広げる。「大橋」×3、ほかの橋×1.5、樋門などはそのまま */
const BIG_MUL=3,BR_MUL=1.5,rMul=n=>typeOf(n)!=='bridge'?1:/大橋/.test(n)?BIG_MUL:BR_MUL;

let lines=[],segs=[],flat=[],T=1,TB=1,BB=null,WP=[],RC=[],FAR=[],ALLP=[],PL=null,RSP=null,W=[],OFF=[],ISS=[],META=null,DBR=[];
let nxt=null,turns=[];const TMIN=45,TWIN=25;
const fm=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';

/* ===== コースの組み立て =====
   線は届いた順・向きのまま使う(並べ替えない)。
   線と線のすき間は座標で測って距離・時間に入れる(速度は次の線)。仮つなぎ(connector)は直前の線の速度で走る扱い。
   s=事務所からの距離(m)、tb=速度どおりに走ったときの経過時間(秒) */
function setCourse(D){lines=[];segs=[];flat=[];ISS=[];META=null;BB=null;let s=0,tb=0,prev=null,psp=null;
 for(const o of (D&&D.lines)||[]){const pts=[];for(let i=0;i<o.c.length;i+=2)pts.push({x:X(o.c[i+1]),y:Y(o.c[i])});if(pts.length<2)continue;
  const k=o.k==='c'?'c':'l',sp=(k==='c'?(psp||o.sp):o.sp)||20,v=sp/3.6,li=lines.length,cl=k==='c'?null:o.cl;
  pts.forEach((p,i)=>{p.li=li;p.sp=sp;p.cl=cl;
   if(i){const d=Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y);s+=d;tb+=d/v;segs.push({a:pts[i-1],b:p,li,k,cl,lv:o.lv})}
   else if(prev){const d=Math.hypot(p.x-prev.x,p.y-prev.y);s+=d;tb+=d/v;if(d>0.01)segs.push({a:prev,b:p,li,k:'g',cl})}
   p.s=s;p.tb=tb;flat.push(p);
   if(!BB)BB={x0:p.x,x1:p.x,y0:p.y,y1:p.y};else{BB.x0=Math.min(BB.x0,p.x);BB.x1=Math.max(BB.x1,p.x);BB.y0=Math.min(BB.y0,p.y);BB.y1=Math.max(BB.y1,p.y)}});
  if(k==='l')psp=sp;prev=pts[pts.length-1];lines.push({pts,s1:s,k,cl,sp,lv:o.lv,n:o.n})}
 T=s||1;TB=tb||1;META=(D&&D.meta)||null;
 ISS=((D&&D.issues)||[]).filter(i=>isFinite(i.lat)&&isFinite(i.lon)).map(i=>({...i,x:X(i.lon),y:Y(i.lat)}));
 nxt=null;lastS=null;lastOn=null;on=false;guard=false;asked=false;pend=null;fresh=false;DM.m=null;calcTurns();buildPts();loadRef()}
function at(s){const F=flat;let lo=0,hi=F.length-1;if(s<=F[0].s)return[F[0],F[0],0];if(s>=F[hi].s)return[F[hi],F[hi],0];
 while(hi-lo>1){const m=(lo+hi)>>1;if(F[m].s<=s)lo=m;else hi=m}const a=F[lo],b=F[hi],d=b.s-a.s;return[a,b,d>0?(s-a.s)/d:0]}
function tbAt(s){if(!flat.length)return 0;const[a,b,u]=at(s);return a.tb+(b.tb-a.tb)*u}
function ptAt(s){if(!flat.length)return null;const[a,b,u]=at(s);return{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,s,li:b.li,d:0}}
function proj(g,x,y){const ax=g.a.x,ay=g.a.y,dx=g.b.x-ax,dy=g.b.y-ay,L=dx*dx+dy*dy;let t=L?((x-ax)*dx+(y-ay)*dy)/L:0;t=Math.max(0,Math.min(1,t));
 const qx=ax+t*dx,qy=ay+t*dy;return{d:Math.hypot(x-qx,y-qy),s:g.a.s+t*Math.sqrt(L),li:g.li,x:qx,y:qy,hd:(Math.atan2(dx,dy)*180/Math.PI+360)%360}}
function nearest(x,y){let m=1e9;const all=[];for(const g of segs){const h=proj(g,x,y);if(h.d<m)m=h.d;all.push(h)}return{m,c:all.filter(h=>h.d<=m+15),a:all}}
/* 点(px,py)のそばを通る回(通過)をコースの順に拾う。filt に合わない線では数えない */
function visits(px,py,rad,filt){const out=[];let cur=null;
 for(const g of segs){if(!filt(g)){if(cur){out.push(cur);cur=null}continue}
  const h=proj(g,px,py);if(h.d<=rad){if(!cur)cur={d:h.d,s:h.s};else if(h.d<cur.d){cur.d=h.d;cur.s=h.s}}else if(cur){out.push(cur);cur=null}}
 if(cur)out.push(cur);return out}
function mergeV(v){v.sort((a,b)=>a.s-b.s);const o=[];for(const e of v){const l=o[o.length-1];if(l&&e.s-l.s<150){if(e.d<l.d)Object.assign(l,e)}else o.push({...e})}return o}
/* 次のポイント(WP)と昼休み地点の候補(RC)を作る。同じ名前の点は1つの橋として数える */
function buildPts(){WP=[];RC=[];DBR=[];
 if(segs.length){const by=new Map();for(const w of W){if(!by.has(w[0]))by.set(w[0],[]);by.get(w[0]).push({x:X(w[2]),y:Y(w[1])})}
  for(const[n,ps]of by){let v=[];const mu=rMul(n);for(const p of ps)v=v.concat(visits(p.x,p.y,WP_R*mu,()=>true).map(e=>({...e,x:p.x,y:p.y})));v=mergeV(v);
   if(!v.length){let b=null;for(const p of ps){const r=nearest(p.x,p.y);if(r.m<=WP_FAR){const h=r.c.reduce((a,c)=>c.d<a.d?c:a);if(!b||h.d<b.d)b={d:h.d,s:h.s,x:p.x,y:p.y}}}if(b)v=[b]}
   v.forEach(e=>WP.push({n,x:e.x,y:e.y,s:e.s}));
   if(v.length)for(const p of ps)DBR.push({x:p.x,y:p.y,r:REST_R*mu,t:typeOf(n)}); // デバッグ表示用の判定範囲
   let r=[];for(const p of ps)r=r.concat(visits(p.x,p.y,REST_R*mu,g=>COUNT_CL.includes(g.cl)));
   mergeV(r).forEach((e,i)=>RC.push({n,i:i+1,s:e.s,key:n+'#'+(i+1)}))}
  WP.sort((a,b)=>a.s-b.s);RC.sort((a,b)=>a.s-b.s)}
 WP.forEach(w=>w.t=typeOf(w.n));const onN=new Set(WP.map(w=>w.n));
 FAR=W.filter(w=>!onN.has(w[0])).map(w=>({n:w[0],x:X(w[2]),y:Y(w[1]),t:typeOf(w[0])}));
 ALLP=W.map(w=>({n:w[0],la:w[1],lo:w[2],x:X(w[2]),y:Y(w[1]),t:typeOf(w[0])})); // タップで選べる施設
 fillRest();updPlan()}
function fillRest(){const sel=$('c_rp'),c=curC(),want=c&&c.cfg?c.cfg.rest||'':'';sel.innerHTML='';
 const add=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.appendChild(o)};
 add('','(未定)');RC.forEach(r=>add(r.key,r.n+' '+r.i+'回目 ('+(r.s/1000).toFixed(1)+' km)'));
 sel.value=RC.some(r=>r.key===want)?want:''}

/* ===== 定刻(β0.36: 案2) =====
   昼の地点があるとき: 午前は、昼休憩の始まりに行き先に着くように(コースを出る時刻＝昼休憩の始まり−行きの時間)倍率k1でのばす。
   午後は、昼休憩の終わり＋戻りの時間にコースを再開し、業務の終わりに事務所に着くように倍率k2でのばす。
   昼の地点がない・間に合わない設定のときは、昼休憩の長さだけ引いて1つの倍率kでのばす。昼休憩なしなら業務の時間いっぱい */
const ids=['c_st','c_en','c_ls','c_le','c_ln','c_rp'];
function hm(v){const[a,b]=(v||'0:0').split(':');return a*3600+b*60}
function updPlan(){const D=curDia(),key=$('c_rp').value,r=RC.find(o=>o.key===key);
 PL=null;RSP=null;const w=[];
 if(segs.length&&D){
  if(!D.st||!D.en)w.push('コースの設定で、業務の時刻を入れてください');
  else{const S=hm(D.st),E=hm(D.en),lun=!!(D.ls&&D.le),A=lun?hm(D.ls):null,B=lun?hm(D.le):null,rs=r?r.s:null,
   hx=typeof hiruPlan==='function'?hiruPlan(rs):{g:0,b:0,ov:null};
   if(E<=S)w.push('業務の終わりが早すぎます');
   else if(lun&&(A<S||B>E||B<=A))w.push('昼休憩が業務の時間に収まっていません');
   else{const P={st:S,en:E,ls:A,le:B,lun,mode:'none',k:(E-S)/TB,rs:null};
    if(lun){P.mode='len';P.k=(E-S-(B-A))/TB;
     if(rs!=null){const t0=tbAt(rs),dm=A-hx.g,ra=B+hx.b,k1=t0>0?(dm-S)/t0:0,k2=TB-t0>0?(E-ra)/(TB-t0):0;
      if(k1>0&&k2>0)Object.assign(P,{mode:'pt',rs,k1,k2,dm,ra,g:hx.g,b:hx.b});else w.push('昼休憩の時刻までに昼の地点へ着けない設定です(昼休憩の長さだけ引いて計算)')}
     if(hx.ov){const s0=hx.ov.s,t0=tbAt(s0),ra=B+hx.ov.b,k2=TB-t0>0?(E-ra)/(TB-t0):0;if(k2>0)P.ov={s:s0,ra,k2,n:hx.ov.n||''}}} // ほかの地点から昼ナビに入った日は、午後だけその日のルートで引き直す
    if(P.k<=0&&P.mode!=='pt')w.push('業務の時間が足りません');else PL=P;
    const rp=PL?(PL.ov?PL.ov.s:PL.rs):null;if(rp!=null)RSP={...ptAt(rp),n:PL.ov?PL.ov.n:(r?r.n:'')}}}}
 $('warn').textContent=w.join(' / ');dbgInfo();if(typeof hpRender==='function')hpRender()}
function plan(s){if(!PL)return null;const t=tbAt(s);
 const dn=typeof hiruDone==='function'&&hiruDone()?300:-1; // 昼が済んだら、昼の地点の少し手前(300m以内)から午後の定刻で数える
 if(PL.ov&&s>PL.ov.s-dn)return PL.ov.ra+(t-tbAt(PL.ov.s))*PL.ov.k2;
 if(PL.mode==='pt')return s>PL.rs-dn?PL.ra+(t-tbAt(PL.rs))*PL.k2:PL.st+t*PL.k1;
 return PL.st+t*PL.k}
function depart(s){if(!PL)return null;if(PL.ov&&Math.abs(s-PL.ov.s)<300)return PL.ov.ra;if(PL.mode==='pt'&&Math.abs(s-PL.rs)<300)return PL.ra;return plan(s)} // 休憩明けにコースを再開すべき時刻

const f2=n=>String(n).padStart(2,'0'),fHM=t=>t==null?'--:--':f2(Math.floor(t/3600)%24)+':'+f2(Math.floor(t%3600/60)),fMS=t=>Math.floor(t/60)+':'+f2(Math.round(t%60));
const fEl=t=>Math.max(0,Math.floor(t/60)),fElH=t=>fEl(t)+'<small>分</small>'; // β0.41: 経過時間は「65分」(時刻の 16:08 と見分けるため、コロンは使わない)
const fH=t=>Math.floor(t/3600)+'時間'+f2(Math.round(t%3600/60))+'分';
const dirs=['北','北東','東','南東','南','南西','西','北西'],rdirs=['前','右前','右','右後ろ','後ろ','左後ろ','左','左前']; // rdirs=進んでいる向きから見た方向
var vw=null; // β0.28: 業務外の現在地表示用のGPS(起動直後の描画でも使うので先頭で宣言)
let pos=null,heading=null,ref=null,lastS=null,lastOn=null,on=false,R=400,near0=null,guard=false,asked=false,pend=null,fresh=false; // pend=遠くへの飛びの確かめ中 fresh=開き直した直後(1回目は今いる場所にすなおに合わせる)

/* 次の曲がり: コース全体を5mごとにたどり、線のつなぎ目もまたいで探す。
   前後25mの向きの変化が45°以上、かつ前後50mで見ても35°以上のときだけ曲がりとする(手描きの小さなガタつきを無視)。
   さらに前後50m先の点がどちらも25m以上離れていること(行き過ぎて戻るジグザグを除く)。
   往復の折り返しもここでUターンとして拾える */
function calcTurns(){turns=[];if(flat.length<2)return;const ST=5,S1=flat[flat.length-1].s,Q=[];
 for(let s=0;s<=S1;s+=ST)Q.push(ptAt(s));
 const hd=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y),ang=(i,n)=>{if(i-n<0||i+n>=Q.length)return 0;const a=Q[i-n],c=Q[i],b=Q[i+n];
  if(Math.hypot(c.x-a.x,c.y-a.y)<1||Math.hypot(b.x-c.x,b.y-c.y)<1)return 0;const d=(hd(c,b)-hd(a,c))*180/Math.PI;return((d+540)%360)-180};
 const far=(i,n)=>i-n>=0&&i+n<Q.length&&Math.hypot(Q[i-n].x-Q[i].x,Q[i-n].y-Q[i].y)>=25&&Math.hypot(Q[i+n].x-Q[i].x,Q[i+n].y-Q[i].y)>=25;
 const cand=[];for(let i=0;i<Q.length;i++){const a1=ang(i,5);if(Math.abs(a1)<TMIN)continue;const a2=ang(i,10);if(Math.abs(a2)<35)continue;
  if(!far(i,10))continue; // 前後50mのどちらかで25m以上離れていない=手描きのジグザグ(行き過ぎて戻る)なので曲がりにしない
  cand.push({s:Q[i].s,t:Math.abs(a2)>Math.abs(a1)?Math.sign(a1)*Math.abs(a2):a1})}
 for(let i=0;i<cand.length;){let best=cand[i],k=i+1;while(k<cand.length&&cand[k].s-cand[k-1].s<=15){if(Math.abs(cand[k].t)>Math.abs(best.t))best=cand[k];k++}turns.push(best);i=k}
 /* 往復の折り返し(寄り道の先端): 前後100mの点どうしが近く、先端だけ離れている所をUターンとして確実に拾う(先端の手描きの乱れに強い) */
 /* β0.24: 判定をゆるめた。前後100mで見る長い折り返しに加え、前後40mで見る短い折り返し(短いひげの先端)も拾う */
 const U=[];for(const[n,mn,rt]of[[20,60,.35],[8,25,.5]])for(let i=n;i+n<Q.length;i++){const a=Q[i-n],c=Q[i],b=Q[i+n],ac=Math.hypot(c.x-a.x,c.y-a.y),cb=Math.hypot(b.x-c.x,b.y-c.y),ab=Math.hypot(b.x-a.x,b.y-a.y);
  if(ac>mn&&cb>mn&&ab<rt*Math.min(ac,cb))U.push({s:c.s,sc:(ac+cb-ab)/(n*ST)})}
 U.sort((a,b)=>a.s-b.s);
 for(let i=0;i<U.length;){let best=U[i],k=i+1;while(k<U.length&&U[k].s-U[k-1].s<=30){if(U[k].sc>best.sc)best=U[k];k++}
  turns=turns.filter(o=>Math.abs(o.s-best.s)>=40);turns.push({s:best.s,t:180});i=k}
 turns.sort((a,b)=>a.s-b.s);
 /* β0.41: Uターンは「同じ道を引き返す所」だけ。別の道や橋へ鋭角に入る所は、鋭い左・右(135)にする。
    前後60m・90mの点どうしが近い(短いひげの先端は前後25m・40m)=同じ道とみなす */
 const P0=s=>s<0||s>S1?null:ptAt(s),sep=(s,d)=>{const a=P0(s-d),b=P0(s+d);return a&&b?Math.hypot(a.x-b.x,a.y-b.y):1e9};
 const isBack=s=>(sep(s,60)<=18&&sep(s,90)<=25)||(sep(s,25)<=9&&sep(s,40)<=12);
 /* 曲がる側(+1=右): 来た向きに対して、出ていく線がどちら側にあるか。重なっていて決められなければ0 */
 const side=(s,ds,mn)=>{let sum=0;for(const d of ds){const a=P0(s-d),b=P0(s+d),a2=P0(s-d+10);if(!a||!b||!a2)continue;const hx=a2.x-a.x,hy=a2.y-a.y,L=Math.hypot(hx,hy);if(L<1)continue;sum+=((b.x-a.x)*hy-(b.y-a.y)*hx)/L/ds.length}return Math.abs(sum)<mn?0:Math.sign(sum)};
 turns.forEach(o=>{const a=Math.abs(o.t);o.c=a>=150?'u':a>=113?135:a>=68?90:45;
  if(o.c==='u'){if(isBack(o.s)){o.r=side(o.s,[20,35,50],3)>=0}else{o.c=135;o.r=(side(o.s,[20,30,40],1)||Math.sign(o.t))>0;o.t=140*(o.r?1:-1)}} // 線が離れていれば帰りの線のある側、重なっていれば右回り
  else o.r=o.t>0});
 /* 線の端の重なり(行き過ぎて少し戻る手描きの誤差)は、強い曲がりが60m以内に2つ続く形になるので、組にして取り除く。
    β0.24: ただし同じ向き(右・右、左・左)に続く2つは、回り込むUターンなので1つのUターンにまとめる(逆向きの組だけ取り除く) */
 const bad=new Set();for(let i=0;i+1<turns.length;i++){const a=turns[i],b=turns[i+1];if(bad.has(a))continue;
  if(b.s-a.s<60&&Math.abs(a.t)>=68&&Math.abs(b.t)>=68&&Math.sign(a.t)===Math.sign(b.t)&&Math.abs(a.t)+Math.abs(b.t)>=150&&isBack((a.s+b.s)/2)){a.c='u';a.t=180*Math.sign(a.t);a.r=a.t>0;bad.add(b);i++;continue}
  if(b.s-a.s<60&&Math.abs(a.t)>=113&&Math.abs(b.t)>=113){bad.add(a);bad.add(b)}}
 turns=turns.filter(o=>!bad.has(o))}
const TI={45:['M8 21V13l8-8','M10.5 5H16v5.5'],90:['M7 21V9h11','M14 5l4 4-4 4'],135:['M7 21V9l10 10','M11.5 19H17v-5.5'],u:['M6 21V9a5 5 0 0 1 10 0v10','M12.5 15.5 16 19l3.5-3.5']};
/* β0.30: 曲がる直前の大きな案内。β0.31: 曲がるまで約20秒(速さが分からない・遅いときは55m)。右の矢印アイコンはやめて、コースの形を大きく描く。
   80m手前で右の四角を黄色にするのはやめた(大きな案内が合図の代わり) */
const BIG_SEC=20,BIG_M0=55;let bigS=null,bigD=0;
const TLAB=(o)=>{const lr=o.r?'右':'左';return o.c==='u'?'Uターン':o.c==45?'斜め'+lr+'へ':o.c==135?'鋭く'+lr+'へ':lr+'に曲がる'};
function bigTurn(off){const e=$('bigT');if(!e)return;
 const o=!off&&lastOn&&!isRest()?turns.find(x=>x.s>lastOn.s+2):null;
 if(!o){if(bigS!=null){bigS=null;e.classList.add('hide')}return}
 const d=o.s-lastOn.s,v=spdV(),trig=v!=null&&v>=3?Math.max(20,Math.min(250,v/3.6*BIG_SEC)):BIG_M0;
 if(bigS!==o.s){if(d>trig){if(bigS!=null){bigS=null;e.classList.add('hide')}return}bigS=o.s;bigD=Math.max(d,1);drawBig(o)}
 else if(d>bigD+25){bigS=null;e.classList.add('hide');return} // 戻ってしまったときは消す
 e.classList.remove('hide');$('bgL').textContent=TLAB(o);$('bgD').innerHTML=Math.max(0,Math.round(d))+'<small> m</small>';
 $('bgB').style.width=Math.max(0,Math.min(100,d/bigD*100))+'%'}
/* 曲がる地点の前後のコースの形を、来た向きが上になるように小さく描く(道路のデータはないので、コースの線だけ) */
function drawBig(o){const cv=$('bgC');if(!cv)return;const dpr=devicePixelRatio||1,W0=cv.clientWidth||110,H0=cv.clientHeight||110;cv.width=W0*dpr;cv.height=H0*dpr;
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W0,H0);
 const c=ptAt(o.s),a=ptAt(Math.max(0,o.s-30)),th=Math.atan2(c.x-a.x,c.y-a.y),co=Math.cos(th),si=Math.sin(th),k=Math.min(W0,H0)/150,cx=W0/2,cy=H0*.5;
 const P2=q=>{const rx=q.x-c.x,ry=q.y-c.y;return[cx+(rx*co-ry*si)*k,cy-(rx*si+ry*co)*k]};
 g.lineCap='round';g.lineJoin='round';
 g.strokeStyle='rgba(150,150,150,.45)';g.lineWidth=5;g.beginPath(); // 近くを通る別のコースの線(薄く)
 for(const q of segs){if(Math.abs((q.a.s+q.b.s)/2-o.s)<90)continue;if(Math.hypot(q.a.x-c.x,q.a.y-c.y)>110&&Math.hypot(q.b.x-c.x,q.b.y-c.y)>110)continue;const A=P2(q.a),B=P2(q.b);g.moveTo(A[0],A[1]);g.lineTo(B[0],B[1])}g.stroke();
 const pts=[];for(let s1=Math.max(0,o.s-70);s1<=Math.min(T,o.s+70);s1+=3)pts.push(P2(ptAt(s1)));
 const ln=(col,w)=>{g.strokeStyle=col;g.lineWidth=w;g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.stroke()};
 ln('#111827',11);ln('#fff',6);
 const L=pts.length;if(L>3){const e1=pts[L-1],e0=pts[L-4],an=Math.atan2(e1[1]-e0[1],e1[0]-e0[0]);g.save();g.translate(e1[0],e1[1]);g.rotate(an);g.fillStyle='#fff';g.strokeStyle='#111827';g.lineWidth=2;
  g.beginPath();g.moveTo(9,0);g.lineTo(-7,-8);g.lineTo(-7,8);g.closePath();g.fill();g.stroke();g.restore()}}
function showTurn(){const tn=$('tn'),o=turns.find(x=>x.s>lastOn.s+2);
 if(!o){tn.classList.add('hide');return}
 const d=o.s-lastOn.s,p=TI[o.c];tn.classList.remove('hide');
 tn.innerHTML='<svg class="'+(!o.r?'m':'')+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+p[0]+'"/><path d="'+p[1]+'"/></svg><b>'+fm(d)+'</b>';tn.setAttribute('aria-label','次の曲がりまで '+fm(d))}

/* ===== 現在地の更新 ===== */
function setPos(x,y,hd){pos={x,y};
 if(hd!=null&&isFinite(hd)&&hd>=0)heading=hd;else{if(!ref)ref={x,y};else if(Math.hypot(x-ref.x,y-ref.y)>6){heading=(Math.atan2(x-ref.x,y-ref.y)*180/Math.PI+360)%360;ref={x,y}}}
 if(!segs.length){render();return}
 if(isRest()){if(RST&&RST.h&&typeof hiruPos==='function')hiruPos(x,y);else restWatch(x,y);render();return} // β0.35: 昼ナビ中は hiru.js // 休憩中は位置(地図)だけ動かし、進み・次のポイントは止める(試走は休憩中でも進む)
 const r=nearest(x,y),raw=on?r.m<=50:r.m<=35;let o=raw,h=null;
 if(!raw)pend=null;
 if(o){const near=v=>r.c.reduce((a,b)=>Math.abs(b.s-v)<Math.abs(a.s-v)?b:a);
  if(lastS==null){const c=r.a.filter(q=>q.d<=50);h=(c.length?c:r.c).reduce((a,b)=>b.s<a.s?b:a)} // 最初は50m以内の線のうち一番手前(朝の事務所では、夕方の帰りの線より出ていく線を優先)
  else{h=near(lastS);
   if(!sim&&!guard&&heading!=null&&r.c.length>1){const v=spdV(); // β0.30: 往復で線が重なる所は、進んでいる向きに合う線を選ぶ(手前でUターンしても帰りの線に乗り移る)
    const df=q=>{const a=Math.abs(q.hd-heading)%360;return a>180?360-a:a};
    if(v!=null&&v>=5&&df(h)>120){const ok=r.c.filter(q=>df(q)<60);if(ok.length)h=ok.reduce((a,b)=>Math.abs(b.s-lastS)<Math.abs(a.s-lastS)?b:a)}}
   if(guard&&Math.abs(h.s-lastS)<=GUARD)pend=null; // 休憩明け: 休憩前の位置の近くに戻ったらすぐコース上
   else if(guard||(!sim&&!fresh&&Math.abs(h.s-lastS)>JUMP)){ // β0.31: 休憩明けに別の区間から再開したときも、遠い飛びと同じく、その線に沿ってJOK(m)走ったら認める // 遠くへの飛び: その線に沿ってJOK(m)先へ進んだら認める。それまではコース外扱い
    const c=pend?near(pend.s):h;
    if(pend&&Math.abs(c.s-pend.s)<100){pend.s=c.s;if(c.s-pend.s0>=JOK){h=c;pend=null}else o=false}
    else{pend={s0:c.s,s:c.s};o=false}}
   else pend=null}}
 on=o;
 if(on){const ps=lastS;lastS=h.s;lastOn=h;guard=false;fresh=false;
  if(!sim&&PL&&PL.rs!=null&&ps!=null&&ps<PL.rs&&lastS>=PL.rs&&lastS-ps<500&&!asked&&!(typeof hiruDone==='function'&&hiruDone())){asked=true;showRB(true)}
  saveProg()}
 near0=r.c.reduce((a,b)=>b.d<a.d?b:a);render()}

/* ===== 休憩モード ===== */
let resting=false,RST=null,rbT=null,sim=null; // sim=試走中の状態 {i,paused,save}。save=試走前の実際の走行の状態
const isRest=()=>resting&&!sim; // 試走中は休憩の表示をしない(試走は実際の走行と別)
const hrOnF=()=>typeof hiruOn==='function'&&hiruOn();
function showRB(v){$('rb').classList.toggle('hide',!v);if(v){const hn=hrOnF();$('rbT').textContent=hn?'昼ナビ地点です':'休憩地点です';$('rbY').textContent=hn?'昼ナビ':'休憩する';$('rbN2').textContent=RSP?RSP.n+' 付近':'';clearTimeout(rbT);rbT=setTimeout(()=>showRB(false),180000)}}
/* β0.24: 休憩は動き出しても終わらない(休憩場所へ走る間に終わってしまっていた)。
   終わるのは ⏸ / 状態の切り替え / コースから80m以上離れたあと、休憩前の位置の近く(前後GUARD m)のコースに戻ったとき。
   休憩中はコースの線を通っても進み具合を動かさない */
/* β0.25: ⏸ で「休憩」「待機」「記録しない」を選ぶ。どれも進み具合を止める一時停止で、違いは日報への記録だけ(k=rest/wait/none) */
/* β0.27: 「記録しない」はなくした(前の版で保存された none は待機として扱う)。待機は走り出したら自動で終わる(nippo.js)。休憩は前後REST_BACK mに戻ったら終わる */
const RK={rest:['休憩中','var(--ok)'],wait:['待機中','var(--late)']},rk=()=>RST&&(RST.k==='wait'||RST.k==='none')?'wait':'rest';
function startRest(at,k,noNp){if(!lines.length){$('msg').textContent='先にコースを読み込んでください';return}
 const s0=at!=null?at:lastS,away=!!(pos&&segs.length&&nearest(pos.x,pos.y).m>80);k=RK[k]?k:'rest';
 RST={id:idx.cur,s:s0,t0:Date.now(),away,k};LS.set('cn_rest',RST);
 if(!noNp){if(k==='rest'&&typeof npRest==='function')npRest();else if(k==='wait'&&typeof npSetK==='function')npSetK('wait')} // 昼ナビは日報を動きに任せる(動けば走行、止まれば休憩) // 日報に記録(記録しないときは何もしない)
 resting=true;pend=null;showRB(false);vis('stc',0);$('rest').classList.add('on');if(k==='rest'&&typeof npLunch==='function')npLunch(true);render()}
function restWatch(x,y){if(!RST)return;const r=nearest(x,y);
 if(!RST.away){if(r.m>80){RST.away=true;LS.set('cn_rest',RST)}return}
 if(r.m<=35&&(RST.s==null||r.c.some(h=>Math.abs(h.s-RST.s)<=REST_BACK))){endRest();$('msg').textContent='コースに戻ったので休憩を終わりました'}}
function endRest(){if(resting&&typeof npLunch==='function')npLunch(false);resting=false;LS.del('cn_rest');if(RST&&RST.s!=null){lastS=RST.s;lastOn=ptAt(RST.s);guard=true;on=false}RST=null;$('rest').classList.remove('on');saveProg(true);render()}
function clearRest(){if(resting&&typeof npLunch==='function')npLunch(false);resting=false;RST=null;LS.del('cn_rest');$('rest').classList.remove('on')}
/* ===== ここから再開・ここから昼休み(地図で選んだ橋・樋門や長押しの地点) =====
   その地点をコースが通る回(往復なら2回)を候補にし、選んだ回の位置に進み具合を合わせる */
function passesAt(o){if(!segs.length)return[];let v;
 if(o.t==='pin'){v=mergeV(visits(o.x,o.y,60,()=>true));if(!v.length){const r=nearest(o.x,o.y);if(r.m<=300)v=[r.c.reduce((a,c)=>c.d<a.d?c:a)]}}
 else{v=WP.filter(w=>w.n===o.n).map(w=>({s:w.s}));if(!v.length){const r=nearest(o.x,o.y);if(r.m<=WP_FAR)v=[r.c.reduce((a,c)=>c.d<a.d?c:a)]}}
 return v.map(e=>e.s).sort((a,b)=>a-b)}
function setProg(s){lastS=s;lastOn=ptAt(s);on=false;guard=false;pend=null;fresh=false;asked=!!(PL&&PL.rs!=null&&s>=PL.rs-300);svS=null;saveProg(true)}
function resumeAt(s,n){if(sim)return;if(resting)clearRest();setProg(s);$('msg').textContent=n+' から再開します';closeSel();render()}
function lunchAt(s,n){if(sim)return;if(resting)clearRest();setProg(s);startRest(s);$('msg').textContent=n+' で昼休みにしました(戻ったらここから再開)';closeSel()}
$('rest').onclick=()=>{if(sim){simPause(!sim.paused);return} // 試走中は再生の一時停止・再開
 if(resting&&RST&&RST.h&&typeof hiruPause==='function'){hiruPause();return} // β0.35: 昼ナビ中
 if(resting){endRest();if(typeof npSetK==='function')npSetK('move');render();return} /* ⏸ で終えたら走り出す合図として日報を走行にする */if(!lines.length){$('msg').textContent='先にコースを読み込んでください';return}vis('stcH',hrOnF());vis('stc',$('stc').classList.contains('hide'))};
$('rbY').onclick=()=>{if(hrOnF())hiruStart(lastS,'pass');else startRest()};$('rbN').onclick=()=>showRB(false);

/* ===== 画面の表示 ===== */
/* 今の速度(GPSの位置の動きから。試走中は出さない) */
const spdV=()=>{if(sim){const q=flat[Math.min(sim.i+1,flat.length-1)];return q?q.sp:null}return typeof npSpeed==='function'?npSpeed():null}; // 試走中はその区間のコース速度
const spdH=()=>{const v=spdV();return v==null?'--':Math.round(v)+'<small> km/h</small>'},spdT=()=>{const v=spdV();return v==null?'':Math.round(v)+' km/h'};
const vis=(id,v)=>$(id).classList.toggle('hide',!v);
/* 予定よりの分(β0.27 ヒステリシス): 定刻通りには45秒未満で入り、90秒以上で出る。分の数字は境目を15秒越えたら変える。0=定刻通り */
const DM={m:null};
function dMin(d){const a=Math.abs(d);let m=DM.m;
 if(m==null)m=a<60?0:Math.floor(a/60);
 else if(m===0){if(a>=90)m=Math.floor(a/60)}
 else if(a<45)m=0;
 else{const c=Math.max(1,Math.floor(a/60));if(c>m&&a>=c*60+15)m=c;else if(c<m&&a<m*60-15)m=c}
 return DM.m=m}
/* コースの終わり(事務所)。いちばん近い事務所の名前を出す */
function endPt(){if(!flat.length)return null;const e=flat[flat.length-1];let n='事務所',bd=300;for(const o of OFF){const d=Math.hypot(o.x-e.x,o.y-e.y);if(d<bd){bd=d;n=o.n}}return{n,s:T,x:e.x,y:e.y,end:1}}
const stK=()=>{const c=typeof npCur==='function'&&NPD?npCur():null;return c?c.k:null}; // 日報の今の行(走行・待機・休憩)
const limV=()=>{if(!lastOn||!lines.length)return null;const L=lines[lastOn.li];return L&&L.sp?Math.round(L.sp):null}; // いま走っている区間の規定速度
/* 規定速度の丸は区間の線と同じ色(β0.25)。仮つなぎは直前の線の区分の色。黄(②)だけ数字を黒に */
const limS=()=>{let li=lastOn?lastOn.li:-1;while(li>0&&!lines[li].cl)li--;const c=li>=0&&lines[li].cl||0;return'background:'+LCOL[c]+';color:'+(c===2?'#111':'#fff')};
/* β0.41: ⏸を押さずに止まっているとき(日報が待機)も、⏸の待機と同じカードを出す。走り出したら(10秒で約20m)画面だけ先に戻す */
const autoWait=()=>!sim&&working()&&stK()==='wait'&&!(typeof npMoving==='function'&&npMoving());
/* 休憩の再開予定: 昼の時間帯の休憩なら、昼休憩の終わり＋戻りの時間(直線の1.3倍を50km/hで見積もり)。それ以外はその地点の定刻 */
const backSec=()=>{if(!pos||!RST||RST.s==null)return 0;const p=ptAt(RST.s),d=Math.hypot(p.x-pos.x,p.y-pos.y);return d<300?0:d*1.3/(50/3.6)};
const lunchRest=()=>{if(!RST||RST.h||rk()!=='rest'||!PL||!PL.lun)return false;const d=new Date(RST.t0),t=d.getHours()*3600+d.getMinutes()*60;return t>=PL.ls-LUN_PRE&&t<PL.le&&!(typeof hiruDone==='function'&&hiruDone()&&!RST.ld)};
const restRe=()=>PL&&lunchRest()&&!(PL.ov&&Math.abs(RST.s-PL.ov.s)<300)?PL.le+backSec():depart(RST.s);
/* 40分以上休んだら、その日の昼休みとみなす: 午後の定刻を休んだ地点から引き直し、いつもの地点でも聞かない(昼ナビのオン・オフに関係なく) */
function lunchCheck(){if(!isRest()||!RST||RST.ld||RST.s==null||Date.now()-RST.t0<LUN_MIN||!lunchRest())return;
 RST.ld=true;LS.set('cn_rest',RST);LS.set('cn_hdone',dkey());LS.set('cn_hday',{d:dkey(),cid:idx.cur,s:RST.s,g:0,b:Math.round(backSec()),n:''});asked=true;saveProg(true);updPlan()}
/* ===== 昼休憩目安(β0.41。昼ナビを使うときだけ) =====
   この先の地点のうち、「今のペースで通過する時刻＋そこから行き先までの時間(50km/h)」が昼休憩の始まりに間に合う、一番先の地点を探す。30分前から出し、過ぎたら消す */
let LG={t:0,v:null};
function lunchGuide(ns){if(Date.now()-LG.t<5000)return LG.v;LG={t:Date.now(),v:null};
 if(!hrOnF()||sim||!on||lastS==null||!PL||!PL.lun||ns<PL.ls-LUN_SHOW||ns>=PL.ls||(typeof hiruDone==='function'&&hiruDone()))return null;
 const sp=typeof hrSpot==='function'?hrSpot():null;if(!sp)return null;const D={x:X(sp.lo),y:Y(sp.la)},k=PL.mode==='pt'?PL.k1:PL.k,tb0=tbAt(lastS);
 const go=s=>{const p=ptAt(s);let t=Math.hypot(p.x-D.x,p.y-D.y)*1.3/(50/3.6);if(typeof hrRoadSec==='function'){const u=hrRoadSec(s);if(u!=null)t=u}return t};
 const lim=PL.rs!=null&&PL.rs>lastS?PL.rs:T;let b=null;for(let s=lastS;s<=lim;s+=100){const tp=ns+(tbAt(s)-tb0)*k;if(tp>PL.ls)break;if(tp+go(s)<=PL.ls)b={s,m:Math.floor((tp-ns)/60)}}
 if(!b)return null;let w=null;for(const q of WP)if(!w||Math.abs(q.s-b.s)<Math.abs(w.s-b.s))w=q;
 const n=w&&Math.abs(w.s-b.s)<=3000?w.n.replace(/^[(（][^)）]*[)）]\s*/,'')+'付近':(b.s/1000).toFixed(1)+' km付近';
 return LG.v='昼休憩目安 '+(b.m<1?'まもなく':b.m+'分後')+'('+n+')'}
function render(){const now=new Date(),ns=now.getHours()*3600+now.getMinutes()*60+now.getSeconds();$('clock').textContent=fHM(ns);
 if(!follow&&!hold&&pos&&!PTR.size&&Date.now()-lastTouch>BACK_MS){follow=true;vc=null} // 指で動かしたあと一定時間で現在地に戻る
 const lb=$('loc');lb.classList.toggle('on',follow&&!!pos);lb.classList.toggle('na',!pos&&(working()||!!sim)); // 現在地ボタン: 追っているとき真ん中が●、動かしたときは空、現在地がないときは薄く
 const chip=$('chip');chip.style.fontSize='';
 if(isRest()&&RST.h&&typeof hiruRender==='function'&&hiruRender()){bigTurn(true);draw(null);return}
 vis('hrCard',0);
 const aw=!isRest()&&autoWait();
 if(isRest()||aw){bigTurn(true);const wt=aw||rk()==='wait',K=RK[wt?'wait':'rest'],t0=aw?npCur().t0:RST.t0,s0=aw?lastS:RST.s,re=s0==null?null:wt?plan(s0):restRe();vis('onCard',0);vis('offCard',0);vis('restCard',1);chip.textContent=K[0];chip.style.color=K[1];$('rLab').textContent=K[0]+'(経過)';$('rNt').textContent=aw?'走り出すと自動で終わります':wt?'走り出すと自動で終わります(⏸でも終了)':'元の場所(前後300m)に戻ると自動で終わります(⏸でも終了)';
  const el=(Date.now()-t0)/1000;$('rEl').innerHTML=fElH(el);$('rRe').textContent=fHM(re);
  fsBar('<span style="color:'+K[1]+'">'+K[0]+' '+fEl(el)+'分</span>','再開予定 '+$('rRe').textContent);draw(null);return}
 vis('restCard',0);if(!on||!pos)bigTurn(true);
 if(!pos){chip.textContent=working()?'業務中':'業務外';chip.style.color=working()?'var(--ok)':'var(--mut)';fsBar(working()?'GPSの電波を待っています':(vw!=null?'GPSの電波を待っています':'現在地ボタンで現在地を表示します'),'');draw();return}
 if(!working()&&!sim){vis('onCard',0);vis('offCard',0);chip.textContent='業務外';chip.style.color='var(--mut)';fsBar('業務外(現在地だけ表示)','');draw();return} // β0.28: 業務外は現在地を地図に出すだけ
 vis('onCard',on);vis('offCard',!on);
 if(sim){chip.textContent=sim.paused?'試走：一時停止中':'試走中';chip.style.color='var(--early)'}
 else if(!working()){chip.textContent='業務外';chip.style.color='var(--mut)'}
 else{const k=stK(); // 状態の丸は表示だけ。待機・休憩の記録中はコース外でもそちらを出す
  if(k==='rest'){chip.textContent=RK[k][0];chip.style.color=RK[k][1]}
  else if(!on){chip.textContent='コース外';chip.style.color='var(--late)'}
  else{chip.textContent='走行中';chip.style.color='var(--early)'}}
 let tg=null;
 if(on){const p0=plan(lastOn.s),e=$('delta');
  if(p0==null){e.textContent='--';e.style.color='';e.classList.remove('ontime');DM.m=null}
  else{const d=sim?sim.dv:ns-p0,m=dMin(d),a=Math.abs(d); // 試走中は定刻から±30分のあいだをゆっくり揺らす(デモ用)
   e.classList.toggle('ontime',!m);e.innerHTML=!m?'定刻通り':m+'分<small>'+(d>0?'遅れ':'早い')+'</small>';e.style.color=!m?'var(--ok)':d>0?(a>300?'var(--bad)':'var(--late)'):'var(--early)'} // いつも分で表す(秒は出さない)
  $('dlab').style.visibility=p0!=null&&!DM.m?'hidden':''; // 定刻通りのときは「予定より」を消す
  nxt=WP.find(w=>w.s>lastOn.s+10)||endPt();$('nx').textContent=nxt?nxt.n:'このコースのポイントは終了'; // β0.27: ポイントが終わったら事務所を最後のポイントに
  if(nxt){const pn=plan(nxt.s);$('nd1').textContent=fm(nxt.s-lastOn.s)+'　'+(pn==null||p0==null?'--:--':fHM(pn+(sim?sim.dv:ns-p0)));$('nd2').textContent='定刻 '+fHM(pn)}
  else{$('nd1').textContent='';$('nd2').textContent=''}
  $('spd').innerHTML=spdH();const lv=limV();$('lim').textContent=lv==null?'':lv;$('lim').style.cssText=limS();vis('lim',lv!=null);showTurn();bigTurn();$('prog').innerHTML=(lastOn.s/1000).toFixed(1)+'/'+(T/1000).toFixed(0)+'<small> km</small>';const lg=lunchGuide(ns);$('lgd').textContent=lg||'';$('onCard').classList.toggle('lg1',!!lg);
  fsBar('<span style="color:'+(e.style.color||'inherit')+'">'+esc(e.textContent.replace(/(遅れ|早い)$/,' $1'))+'</span>'+(spdT()?'　'+spdT():'')+(limV()!=null?' <span class="lim" style="'+limS()+'">'+limV()+'</span>':''),nxt?'次：'+esc(nxt.n)+'　'+esc($('nd1').textContent)+'　<span class="lab">'+esc($('nd2').textContent)+'</span>'+(lg?'<br><span style="color:#0e7490">'+esc(lg)+'</span>':''):'')}
 else{let lab,ts;
  if(lastOn){const atEnd=!guard&&lines[lastOn.li].s1-lastOn.s<40&&lastOn.li<lines.length-1;
   if(atEnd){tg=lines[lastOn.li+1].pts[0];lab='次の区間の入口';ts=tg.s}else{tg=lastOn;lab=guard?'戻り地点(休憩前の位置)':'戻り地点';ts=lastOn.s}}
  else{tg=near0;lab='コースの最寄り点';ts=near0.s}
  const dx=tg.x-pos.x,dy=tg.y-pos.y,dist=Math.hypot(dx,dy),b=(Math.atan2(dx,dy)*180/Math.PI+360)%360;
  $('tgLab').textContent=lab;$('tgDist').textContent=dist<1000?Math.round(dist)+' m':(dist/1000).toFixed(1)+' km';
  $('tgDir').textContent=heading==null?dirs[Math.round(b/45)%8]+'(北が上)':rdirs[Math.round((((b-heading)%360)+360)%360/45)%8];$('arr').style.transform='rotate('+(b-(heading||0))+'deg)';$('tgPlan').textContent=fHM(guard?depart(ts):plan(ts));$('spd2').innerHTML=spdH();
  fsBar('<span style="color:var(--late)">コース外</span> '+esc(lab)+' '+$('tgDist').textContent+' '+$('tgDir').textContent+(spdT()?'　'+spdT():''),'')}
 draw(tg)}
let infoH=0;setInterval(()=>{const h=$('info').offsetHeight;if(!fs&&h&&h!==infoH){infoH=h;fitMap()}},400); // 情報カードの高さが変わったら地図の高さを合わせる
function fsBar(a,b){if(fs)$('fsb').innerHTML='<div>'+a+'</div>'+(b?'<div style="font-size:15px">'+b+'</div>':'')}

/* ===== 地図 ===== */
let follow=true,vc=null,lastTouch=0,hold=false,sel=null,fs=false;const PTR=new Map(); // hold=検索で動かした(現在地を押すまで戻さない) sel=検索で選んだ施設 fs=全画面
const clampR=r=>Math.max(RMIN,Math.min(RMAX,r));
function center(){if(follow&&pos)return pos;if(vc)return vc;if(BB)return{x:(BB.x0+BB.x1)/2,y:(BB.y0+BB.y1)/2};return pos}
function fitAll(){if(!BB)return;const cv=$('cv'),w=cv.clientWidth||300,h=cv.clientHeight||220,m=Math.min(w,h);
 R=clampR(Math.max((BB.x1-BB.x0)/2*m/w,(BB.y1-BB.y0)/2*m/h)*1.08+20);vc={x:(BB.x0+BB.x1)/2,y:(BB.y0+BB.y1)/2}}
const tiles=new Map();let rq=0,raf=0;
const redraw=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;render()})};
function tile(z,x,y){const ly=MST==='pale'?'pale':MST==='air'?'seamlessphoto':'std',k=ly+'/'+z+'/'+x+'/'+y; // β0.33: 航空写真(全国最新写真・シームレス)は jpg
 let i=tiles.get(k);if(!i){i=new Image();i.onload=()=>{if(!rq)rq=setTimeout(()=>{rq=0;render()},120)};i.src='https://cyberjapandata.gsi.go.jp/xyz/'+k+(ly==='seamlessphoto'?'.jpg':'.png');tiles.set(k,i);if(tiles.size>400)tiles.delete(tiles.keys().next().value)}return i}
function draw(tg){const cv=$('cv'),dpr=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;cv.width=w*dpr;cv.height=h*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
 const cs=getComputedStyle(document.documentElement),C=center();
 if(!C){g.fillStyle=cs.getPropertyValue('--mut');g.font='15px sans-serif';g.fillText('コースを追加すると地図に表示されます',16,h/2);return}
 const k=Math.min(w,h)/2/R,P=(x,y)=>[w/2+(x-C.x)*k,h/2-(y-C.y)*k],vx=w/2/k+40,vy=h/2/k+40;
 const inV=(x,y)=>Math.abs(x-C.x)<vx&&Math.abs(y-C.y)<vy,segV=q=>!(Math.max(q.a.x,q.b.x)<C.x-vx||Math.min(q.a.x,q.b.x)>C.x+vx||Math.max(q.a.y,q.b.y)<C.y-vy||Math.min(q.a.y,q.b.y)>C.y+vy);
 const la=43.22+C.y/KY,lo=141.78+C.x/KX,rad=Math.PI/180,z=Math.max(5,Math.min(18,Math.round(Math.log2(156543.034*Math.cos(la*rad)*k)))),n=2**z;
 const tx=(lo+180)/360*n,ty=(1-Math.log(Math.tan(la*rad)+1/Math.cos(la*rad))/Math.PI)/2*n,ts=256*156543.034*Math.cos(la*rad)/n*k;
 if(MST==='mono'){g.fillStyle=cs.getPropertyValue('--card').trim()||'#fff';g.fillRect(0,0,w,h)}
 for(let x=Math.floor(tx-w/2/ts);x<=Math.floor(tx+w/2/ts);x++)for(let y=Math.floor(ty-h/2/ts);y<=Math.floor(ty+h/2/ts);y++){const i=tile(z,((x%n)+n)%n,y);if(i.complete&&i.naturalWidth)g.drawImage(i,w/2+(x-tx)*ts,h/2+(y-ty)*ts,ts+1,ts+1)}
 if(MST==='mono'){g.globalCompositeOperation='saturation';g.fillStyle='#808080';g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over'} // 白黒は地図の層だけ(線や記号はこのあと色で描く)
 g.lineCap='round';g.lineJoin='round';
 const path=f=>{g.beginPath();for(const q of segs){if(!f(q)||!segV(q))continue;const a=P(q.a.x,q.a.y),b=P(q.b.x,q.b.y);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}g.stroke()};
 /* 線は区分ごとに基準色で塗る。通った区間(現在の位置より手前)は薄くする。⑤徒歩は太線 */
 const ps=lastS==null?-1:lastS;
 /* β0.16(B案): 通った区間は色のまま、細く・やや薄く(不透明度0.6) */
 const hf=typeof hiruFade==='function'&&hiruFade(); // β0.35: 昼ナビ中・下見中はコースを薄く
 for(const done of [true,false]){g.globalAlpha=(done?.6:1)*(hf?.3:1);
  const run=q=>q.k!=='c'&&(q.b.s<=ps)===done;
  g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=done?6:10;path(q=>run(q)&&q.cl!==5);g.lineWidth=done?8:13;path(q=>run(q)&&q.cl===5);
  g.strokeStyle='#fff';g.lineWidth=done?4.5:8;path(q=>run(q)&&q.cl!==5);g.lineWidth=done?6.5:11;path(q=>run(q)&&q.cl===5);
  for(const c of [1,2,3,4,5,0]){g.strokeStyle=LCOL[c];g.lineWidth=c===5?(done?4:7):(done?2.5:(ps<0?4:3));path(q=>run(q)&&(q.cl||0)===c)}}
 g.globalAlpha=1;
 /* これから走る1km: 太く白い縁取りで強調し、走る向きの「>」を並べる。交差・重なりでも進む線が分かる */
 if(ps>=0&&!isRest()){const ah=q=>q.k!=='c'&&q.b.s>ps&&q.a.s<ps+AHEAD;
  g.strokeStyle='rgba(0,0,0,.4)';g.lineWidth=16;path(ah);g.strokeStyle='#fff';g.lineWidth=13;path(ah);
  for(const c of [1,2,3,4,5,0]){g.strokeStyle=LCOL[c];g.lineWidth=8;path(q=>ah(q)&&(q.cl||0)===c)}
  g.lineWidth=2.5;g.strokeStyle='#fff';
  for(let s1=Math.ceil((ps+40)/CHEV)*CHEV;s1<ps+AHEAD&&s1<T;s1+=CHEV){const a=ptAt(s1-6),b=ptAt(s1+6),m=ptAt(s1);if(!inV(m.x,m.y))continue;
   const A=P(a.x,a.y),B=P(b.x,b.y),M=P(m.x,m.y),r=Math.atan2(B[1]-A[1],B[0]-A[0]);g.save();g.translate(M[0],M[1]);g.rotate(r);
   g.beginPath();g.moveTo(-3,-4);g.lineTo(2,0);g.lineTo(-3,4);g.stroke();g.restore()}
  /* 次の曲がり: 曲がる地点の前後35mをコースの形のまま太い矢印で描く */
  const o=turns.find(x=>x.s>ps+2);
  if(o&&o.s-ps<TURN_SHOW&&o.s-ps>30){ // 30m以内は現在地の矢印と重なるので出さない(右上の四角で案内)
   const pts=[];for(let s1=Math.max(ps,o.s-35);s1<=o.s+35;s1+=3)pts.push(ptAt(s1));
   if(pts.length>2&&pts.some(q=>inV(q.x,q.y))){const S=pts.map(q=>P(q.x,q.y)),L=S.length;
    const line=()=>{g.beginPath();g.moveTo(S[0][0],S[0][1]);for(let i=1;i<L-2;i++)g.lineTo(S[i][0],S[i][1]);g.stroke()};
    const ang=Math.atan2(S[L-1][1]-S[L-3][1],S[L-1][0]-S[L-3][0]),head=(w)=>{g.save();g.translate(S[L-1][0],S[L-1][1]);g.rotate(ang);g.beginPath();g.moveTo(w,0);g.lineTo(-w*1.1,-w);g.lineTo(-w*1.1,w);g.closePath();g.fill();g.restore()};
    if(o.c==='u'){const a0=pts[0],a1=pts[Math.min(5,L-1)],A0=P(a0.x,a0.y),A1=P(a1.x,a1.y),M=P(ptAt(o.s).x,ptAt(o.s).y);  // Uターンは形がつぶれるのでアイコンで描く
     g.save();g.translate(M[0],M[1]);g.rotate(Math.atan2(A1[0]-A0[0],-(A1[1]-A0[1])));g.scale(o.r?1.6:-1.6,1.6);g.translate(-12,-14);
     for(const[c,wd]of[['#111827',6],['#fff',3]]){g.strokeStyle=c;g.lineWidth=wd;for(const d of TI.u)g.stroke(new Path2D(d))}g.restore()}
    else{g.strokeStyle='#111827';g.fillStyle='#111827';g.lineWidth=13;line();head(12);  // 白い矢印に黒い縁(現在地の紺の矢印と区別)
     g.strokeStyle='#fff';g.fillStyle='#fff';g.lineWidth=7;line();head(8)}}}}
 drawTrk(P,inV);if(typeof hiruDraw==='function')hiruDraw(g,P,inV);
 /* 参考の軌跡(β0.27): 実際に走った線を細い黒の破線で重ねる。表示だけで、進み具合・定刻には使わない */
 if(REF&&refOn&&REF.length>1){const L=()=>{g.beginPath();let pv=false;for(const q of REF){if(!inV(q.x,q.y)){pv=false;continue}const p=P(q.x,q.y);if(pv)g.lineTo(p[0],p[1]);else g.moveTo(p[0],p[1]);pv=true}g.stroke()};
  g.setLineDash([]);g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=5;L();g.setLineDash([7,5]);g.strokeStyle='#111';g.lineWidth=2.5;L();g.setLineDash([])}
 g.setLineDash([8,6]);g.strokeStyle='#fff';g.lineWidth=7;path(q=>q.k==='c'&&q.lv==='critical');g.lineWidth=5;path(q=>q.k==='c'&&q.lv!=='critical');
 g.strokeStyle='#808080';g.lineWidth=5;path(q=>q.k==='c'&&q.lv==='critical');g.lineWidth=3;path(q=>q.k==='c'&&q.lv!=='critical');g.setLineDash([]); // 仮つなぎ(300m超は太く)
 g.font='bold 12px sans-serif';g.lineWidth=3;const pr=R>3200?3:5,lbl=(t,c)=>{g.lineWidth=3;g.strokeStyle='#fff';g.strokeText(t[0],t[1],t[2]);g.fillStyle=c||'#111';g.fillText(t[0],t[1],t[2])};
 g.globalAlpha=.5;for(const q of FAR){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y);g.fillStyle=COL[q.t];g.beginPath();g.arc(p[0],p[1],3,0,7);g.fill()}g.globalAlpha=1; // コースから外れた橋・樋門
 if(R<=800){g.font='11px sans-serif';for(const q of FAR){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y);lbl([q.n,p[0]+6,p[1]+4],'#6b7280')}g.font='bold 12px sans-serif'}
 for(const q of WP){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y),nx=q===nxt;g.fillStyle=nx?'#0a8a3a':COL[q.t];g.strokeStyle='#fff';g.beginPath();g.arc(p[0],p[1],nx?8:pr,0,7);g.fill();g.lineWidth=2;g.stroke();
  if(R<=800||nx)lbl([q.n,p[0]+9,p[1]+4])}
 if(RSP&&inV(RSP.x,RSP.y)){const p=P(RSP.x,RSP.y);g.fillStyle='#1f6fd1';g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(p[0],p[1],11,0,7);g.fill();g.stroke();g.fillStyle='#fff';g.font='bold 12px sans-serif';g.textAlign='center';g.fillText('昼',p[0],p[1]+4);g.textAlign='left'}
 drawMemo(P,inV,lbl);
 for(const q of OFF){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y);g.fillStyle='#111';g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.rect(p[0]-7,p[1]-7,14,14);g.fill();g.stroke();lbl([q.n,p[0]+11,p[1]+4])}
 if(dbg&&R<=1600){g.setLineDash([4,4]);g.lineWidth=1.5;for(const q of DBR){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y);g.strokeStyle=COL[q.t];g.beginPath();g.arc(p[0],p[1],q.r*k,0,7);g.stroke()}g.setLineDash([])} // 通過の判定範囲
 if(dbg)for(const q of ISS){if(!inV(q.x,q.y))continue;const p=P(q.x,q.y);g.fillStyle=q.level==='error'?'#c9372c':'#f08c00';g.strokeStyle='#fff';g.lineWidth=2;
  g.beginPath();g.moveTo(p[0],p[1]-11);g.lineTo(p[0]+10,p[1]+7);g.lineTo(p[0]-10,p[1]+7);g.closePath();g.fill();g.stroke();g.fillStyle='#fff';g.font='bold 12px sans-serif';g.textAlign='center';g.fillText('!',p[0],p[1]+5);g.textAlign='left'}
 if(sel&&inV(sel.x,sel.y)){const p=P(sel.x,sel.y);g.strokeStyle='#fff';g.lineWidth=7;g.beginPath();g.arc(p[0],p[1],15,0,7);g.stroke();g.strokeStyle='#e11d48';g.lineWidth=4;g.stroke();if(sel.t==='pin'){g.fillStyle='#e11d48';g.beginPath();g.arc(p[0],p[1],4,0,7);g.fill()}lbl([sel.n,p[0]+18,p[1]+5])} // 検索で選んだ施設
 if(bal&&dbg){const p=P(bal.x,bal.y);g.strokeStyle='#111';g.lineWidth=3;g.beginPath();g.arc(p[0],p[1]-2,15,0,7);g.stroke();placeBal(p,w,h)}else if(bal)closeBal();
 if(tg){const t=P(tg.x,tg.y);g.strokeStyle='#7c3aed';g.lineWidth=4;g.beginPath();g.arc(t[0],t[1],11,0,7);g.stroke()}
 if(pos){const p=P(pos.x,pos.y);g.save();g.translate(p[0],p[1]);g.rotate((heading||0)*Math.PI/180);g.fillStyle=ME_COL;g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.moveTo(0,-15);g.lineTo(11,12);g.lineTo(0,7);g.lineTo(-11,12);g.closePath();g.fill();g.stroke();g.restore()}
 g.font='11px sans-serif';g.lineWidth=3;const s2='出典:国土地理院';const by=fs?Math.min(h-8,document.querySelector('.btns').getBoundingClientRect().top-10):h-8; // 全画面ではボタンの上に出典を出す
 /* 縮尺バー(β0.24): 地図の幅の1/4くらいに収まる切りのいい長さ(1・2・5×10のべき乗) */
 let sm=1;const mx=w/4/k;for(const b of [1,2,5])for(let e=1;e<=5;e++){const v=b*10**e;if(v<=mx&&v>sm)sm=v}
 const bl=sm*k,bx=8,byy=by-4,s1=(sm>=1000?sm/1000+' km':sm+' m')+'・北が上';
 g.lineCap='butt';for(const[c,lw]of[['#fff',6],['#222',2.5]]){g.strokeStyle=c;g.lineWidth=lw;g.beginPath();g.moveTo(bx,byy-6);g.lineTo(bx,byy);g.lineTo(bx+bl,byy);g.lineTo(bx+bl,byy-6);g.stroke()}g.lineCap='round';
 g.lineWidth=3;g.strokeStyle='#fff';g.fillStyle='#222';g.strokeText(s1,bx+bl+6,by);g.fillText(s1,bx+bl+6,by);g.textAlign='right';g.strokeText(s2,w-8,by);g.fillText(s2,w-8,by);g.textAlign='left'}
/* 指で動かす(1本指)・つまんで拡大縮小(2本指)・マウスホイール */
(()=>{const cv=$('cv');let moved=0,lpT=null,t0=0,multi=false;
 const kk=()=>Math.min(cv.clientWidth,cv.clientHeight)/2/R;
 const toW=e=>{const C=center(),r=cv.getBoundingClientRect(),k=kk();return{x:C.x+(e.clientX-r.left-r.width/2)/k,y:C.y-(e.clientY-r.top-r.height/2)/k}};
 const cancelLP=()=>{clearTimeout(lpT);lpT=null};
 /* タップ: 橋・樋門の点の近く(指で22px以内)なら、その施設を選ぶ */
 const tap=e=>{if(!center())return;const w=toW(e),k=kk();
  if(dbg){let bi=null,bdi=22/k;for(const i of ISS){const d=Math.hypot(i.x-w.x,i.y-w.y);if(d<bdi){bdi=d;bi=i}}if(bi){showIssue(bi);return}} // デバッグ中は「!」の印を優先
  if(bal){closeBal();render()} // 何もない所をタップすると吹き出しを閉じる
  if(mvM)return; // 旗を動かしている最中はタップで何も選ばない
  {const m=memoAt(w,k);if(m){showMemo(m);return}if(memoSel)closeMemo()}
  let b=null,bd=22/k;for(const o of ALLP){const d=Math.hypot(o.x-w.x,o.y-w.y);if(d<bd){bd=d;b=o}}if(b)pick(b,false)};
 /* 長押し(0.6秒): 何もない所でも、その地点を目的地として選ぶ */
 const longPress=e=>{if(mvM)return;const w=toW(e);try{navigator.vibrate&&navigator.vibrate(30)}catch(x){}
  {const m=memoAt(w,kk());if(m){memoSel=m;memoForm(m);render();return}} // β0.32: 旗の上の長押しは、そのメモを直す
  if(pos&&!sim&&Math.hypot(w.x-pos.x,w.y-pos.y)*kk()<=30){const q={x:pos.x,y:pos.y};pick({n:'現在地',t:'pin',cur:1,x:q.x,y:q.y,la:+(q.y/KY+43.22).toFixed(6),lo:+(q.x/KX+141.78).toFixed(6)},false);return} // β0.41: 現在地の印の近く(指1本分)なら、押した瞬間の現在地に合わせる
  pick({n:'地図で選んだ地点',t:'pin',x:w.x,y:w.y,la:+(w.y/KY+43.22).toFixed(6),lo:+(w.x/KX+141.78).toFixed(6)},false)};
 cv.addEventListener('pointerdown',e=>{try{cv.setPointerCapture(e.pointerId)}catch(x){}PTR.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;
  if(PTR.size===1){multi=false;t0=Date.now();const ev={clientX:e.clientX,clientY:e.clientY};cancelLP();lpT=setTimeout(()=>{lpT=null;if(PTR.size===1&&moved<8&&!multi){t0=0;longPress(ev)}},600)}else{multi=true;cancelLP()}});
 cv.addEventListener('pointermove',e=>{const o=PTR.get(e.pointerId);if(!o)return;const C=center();if(!C)return;const nw={x:e.clientX,y:e.clientY};
  if(PTR.size===1){if(multi){PTR.set(e.pointerId,nw);return} // 2本指のあと残った指では地図を動かさない
   const dx=nw.x-o.x,dy=nw.y-o.y;moved+=Math.abs(dx)+Math.abs(dy);if(moved<4)return;if(moved>=8)cancelLP();const k=kk();vc={x:C.x-dx/k,y:C.y+dy/k};follow=false}
  else{const[a,b]=[...PTR.entries()].filter(([id])=>true).slice(0,2),oa=a[1],ob=b[1],na=a[0]===e.pointerId?nw:oa,nb=b[0]===e.pointerId?nw:ob;
   const d0=Math.hypot(oa.x-ob.x,oa.y-ob.y),d1=Math.hypot(na.x-nb.x,na.y-nb.y),k=kk(),mx=((na.x+nb.x)-(oa.x+ob.x))/2,my=((na.y+nb.y)-(oa.y+ob.y))/2;
   if(follow&&pos){if(d0>10&&d1>10)R=clampR(R*d0/d1)} // 追従中は縮尺だけ変えて追従を続ける
   else{vc={x:C.x-mx/k,y:C.y+my/k};if(d0>10&&d1>10)R=clampR(R*d0/d1);follow=false}}
  PTR.set(e.pointerId,nw);lastTouch=Date.now();redraw()});
 const up=e=>{const single=PTR.size===1&&!multi;PTR.delete(e.pointerId);lastTouch=Date.now();cancelLP();
  if(e.type==='pointerup'&&single&&moved<4&&t0&&Date.now()-t0<600)tap(e)};
 cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('wheel',e=>{e.preventDefault();const C=center();if(!C)return;if(!(follow&&pos)){vc={...C};follow=false}R=clampR(R*(e.deltaY>0?1.25:0.8));lastTouch=Date.now();redraw()},{passive:false})})();
$('zo').onclick=()=>{R=clampR(R*2);render()};$('zi').onclick=()=>{R=clampR(R/2);render()};
$('all').onclick=()=>{fitAll();follow=false;lastTouch=Date.now();render()};
$('loc').onclick=()=>{if(!working()&&!sim&&vw==null)viewGps(); // β0.28: 業務外でも現在地ボタンでGPSを使う(地図に出すだけ)
 if(!pos)return;follow=true;vc=null;hold=false;render()};
/* ===== 施設の検索・ナビ・全画面 ===== */
const nrm=t=>String(t).normalize('NFKC').replace(/\s/g,'').toLowerCase(); // 全角/半角・空白の違いを無視
$('srch').onclick=()=>{const v=$('sp').classList.contains('hide');vis('sp',v);$('srch').classList.toggle('on',v);if(v)setTimeout(()=>$('sq').focus(),50)};
$('sq').oninput=()=>{const q=nrm($('sq').value),box=$('sr');box.innerHTML='';if(!q)return;const seen=new Set();
 let L=W.filter(w=>{const k=w[0]+'|'+w[1]+'|'+w[2];if(seen.has(k)||!nrm(w[0]).includes(q))return false;seen.add(k);return true}).map(w=>({n:w[0],la:w[1],lo:w[2],x:X(w[2]),y:Y(w[1]),t:typeOf(w[0])}));
 if(pos)L.forEach(o=>o.d=Math.hypot(o.x-pos.x,o.y-pos.y)),L.sort((a,b)=>a.d-b.d);
 if(!L.length){box.innerHTML='<div class="lab">見つかりませんでした</div>';return}
 for(const o of L.slice(0,50)){const d=document.createElement('div');d.className='sr';const a=document.createElement('span'),dot=document.createElement('i'),b=document.createElement('span');
  dot.className='dt';dot.style.background=COL[o.t];a.append(dot,o.n);b.className='lab';b.textContent=TYN[o.t]+(o.d!=null?'・'+fm(o.d):'');d.append(a,b);d.onclick=()=>pick(o);box.appendChild(d)}};
/* 「!」の印の吹き出し(1行目=種類、その下=説明。幅は地図の70%まで、説明は4行まで) */
let bal=null;
function showIssue(i){bal=i;const b=$('bal');b.querySelector('b').textContent=(i.level==='error'?'✖ ':'⚠ ')+(i.kind||'指摘');b.querySelector('div').textContent=i.message||'';b.classList.toggle('err',i.level==='error');b.classList.remove('hide');render()}
function closeBal(){bal=null;$('bal').classList.add('hide')}
function placeBal(p,w,h){const b=$('bal'),r=$('cv').getBoundingClientRect();if(p[0]<0||p[0]>w||p[1]<0||p[1]>h){b.style.visibility='hidden';return}
 b.style.visibility='';b.style.maxWidth=Math.round(w*.7)+'px';const bw=b.offsetWidth,bh=b.offsetHeight;
 let x=r.left+p[0]-bw/2;x=Math.max(r.left+6,Math.min(r.right-6-bw,x));let y=r.top+p[1]-bh-20;if(y<r.top+6)y=r.top+p[1]+18;
 b.style.left=Math.round(x)+'px';b.style.top=Math.round(y)+'px'}
$('bal').onclick=()=>{closeBal();render()};addEventListener('scroll',()=>{if(bal)redraw()},{passive:true});
function pick(o,move=true){if(memoSel){memoSel=null;vis('mm',0)}const C=center();sel=o;follow=false;hold=true;vc=move?{x:o.x,y:o.y}:(C?{x:C.x,y:C.y}:{x:o.x,y:o.y});if(move)R=Math.min(R,400);$('ssN').textContent=o.n;$('ssD').textContent=o.cur?'':(o.t==='pin'?'':TYN[o.t]+'・')+(pos?'ここから約'+fm(Math.hypot(o.x-pos.x,o.y-pos.y)):'');vis('ss',1);
 /* コースが通る地点なら「ここから再開」「ここから昼休み」を出す(往復で2回通るなら何回目かを選ぶ) */
 const v=sim?[]:passesAt(o),sv=$('ssV');sv.innerHTML='';v.forEach((s1,i)=>{const op=document.createElement('option');op.value=s1;op.textContent=(v.length>1?(i+1)+'回目の通過 ':'')+'('+(s1/1000).toFixed(1)+' km・定刻 '+fHM(plan(s1))+')';sv.appendChild(op)});
 if(v.length&&lastS!=null){let b=0;v.forEach((s1,i)=>{if(Math.abs(s1-lastS)<Math.abs(v[b]-lastS))b=i});sv.selectedIndex=b} // 今の位置に近い回を最初に選んでおく
 $('ssL').textContent=hrOnF()?'ここから昼ナビ':'ここから昼休み';
 vis('ssC',v.length>0);$('ss').classList.toggle('wrap',v.length>0);render()}
function closeSel(){sel=null;hold=false;lastTouch=Date.now();vis('ss',0);vis('ssC',0);render()}
$('ssX').onclick=closeSel;
$('ssR').onclick=()=>{if(sel&&$('ssV').value!=='')resumeAt(+$('ssV').value,sel.n)};
$('ssL').onclick=()=>{if(sel&&$('ssV').value!==''){if(hrOnF())hiruStart(+$('ssV').value,'press',sel.n);else lunchAt(+$('ssV').value,sel.n)}};
/* 状態(移動・待機・休憩)の切り替え: 上の丸い表示をタップ */
/* ⏸ の選択(休憩・待機・記録しない) */
$('stc').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.k;vis('stc',0);if(k==='x'||resting||sim)return;if(k==='hiru'){hiruStart(lastS,'pause');return}startRest(null,k)};
/* Googleマップのルート案内(車)を開く。渡すのは目的地の座標だけ */
$('nav').onclick=()=>{if(!sel)return;window.open('https://www.google.com/maps/dir/?api=1&destination='+sel.la+','+sel.lo+'&travelmode=driving','_blank','noopener');if(fs)setFs(false)}; // 全画面は閉じて戻る
/* ===== お問い合わせ(メール) ===== 件名にバージョン、本文に端末の種類を入れる。コース名や位置は入れない(社外秘) */
const mailAddr=()=>MAIL.join('@');
function devInfo(){const u=navigator.userAgent;let os=/iPhone|iPad|iPod/.test(u)?(/iPad/.test(u)?'iPad':'iPhone')+' iOS '+((/OS (\d+)_(\d+)/.exec(u)||[]).slice(1).join('.')||'?'):/Android/.test(u)?'Android '+((/Android ([\d.]+)/.exec(u)||[])[1]||'?'):/Mac/.test(u)?'Mac':/Windows/.test(u)?'Windows':'その他';
 const br=/CriOS|Chrome/.test(u)&&!/Edg/.test(u)?'Chrome':/Edg/.test(u)?'Edge':/FxiOS|Firefox/.test(u)?'Firefox':/Safari/.test(u)?'Safari':'その他';
 const sa=(navigator.standalone||matchMedia('(display-mode: standalone)').matches)?'ホーム画面のアプリ':'ブラウザ';return os+' / '+br+' / '+sa}
$('mail').onclick=e=>{e.preventDefault();location.href='mailto:'+mailAddr()+'?subject='+encodeURIComponent('かわぱと！ '+VER.split(' ')[0]+' について')+'&body='+encodeURIComponent('\n\n\n----(ここから下は消さないでください)----\nバージョン: '+VER+'\n端末: '+devInfo())};
(()=>{const a=document.createElement('a');a.href='#';a.textContent=mailAddr();a.onclick=$('mail').onclick;a.style.color='inherit';$('tmail').appendChild(a)})();
function setFs(v){fs=v;document.body.classList.toggle('mapfull',fs);$('fs').classList.toggle('on',fs);vis('fsb',fs);if(fs)render();else fitMap()}
$('fs').onclick=()=>setFs(!fs);
/* 地図の高さ: 上の情報カードとボタン列まで1画面に収まる最大の高さにする(最低240px) */
let fitW=0;
function fitMap(){if(fs)return;const cv=$('cv'),lc=$('listCard'),sb=parseFloat(getComputedStyle(document.documentElement).paddingBottom)||0;
 let top=cv.getBoundingClientRect().top+scrollY; // β0.32: コース一覧はボタン列の下に移したので差し引かない
 const h=Math.floor(innerHeight-top-10-document.querySelector('.btns').offsetHeight-12-sb);cv.style.height=Math.max(240,h)+'px';fitW=innerWidth;render()}
addEventListener('resize',()=>{if(innerWidth!==fitW)fitMap()}); // 縦横の切り替え時だけ(スクロールでのアドレスバーの伸び縮みでは変えない)
addEventListener('orientationchange',()=>setTimeout(fitMap,300));addEventListener('load',fitMap);

/* ===== コースの保存・読み込み ===== */
const LS={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let idx=LS.get('cn_idx')||{cur:null,list:[]},fmode=null,dbg=!!LS.get('cn_dbg'),MST=LS.get('cn_map')||'std'; // MST=地図の見た目 std標準/pale淡色/mono白黒/air航空写真
/* ===== 実際の走行の記録(日付つきで端末に保存。日付が変わったら消す) ===== */
const dkey=()=>{const d=new Date();return d.getFullYear()+'-'+f2(d.getMonth()+1)+'-'+f2(d.getDate())};
let day=dkey(),svS=null;
const working=()=>{const w=LS.get('cn_work');return!!(w&&w.d===dkey())};
/* ===== β0.32: メニュー(右上の☰)。タブでコース・軌跡・メモ・設定を切り替える ===== */
let mnTab='c';
function mnShow(t){mnTab=t;for(const b of $('mtabs').children)b.classList.toggle('on',b.dataset.t===t);for(const k of['c','t','m','s'])vis('mp_'+k,k===t);
 if(t==='c'){head();renderList();if(typeof hpRender==='function')hpRender()}
 if(t==='t')renderTk();if(t==='m')renderMemoList();if(t==='s'&&typeof hkRender==='function'){hkRender();hlRender()}if(t==='s')$('mver').textContent=VER+'　© 2026 kawapatoapp'}
function mnOpen(t){if(fs)return;vis('menu',1);document.body.classList.add('mnopen');mnShow(t||mnTab)}
function mnClose(){vis('menu',0);document.body.classList.remove('mnopen');render()}
$('mnB').onclick=()=>mnOpen();$('mnX').onclick=mnClose;
$('mtabs').onclick=e=>{const b=e.target.closest('button');if(b)mnShow(b.dataset.t)};

/* ===== β0.31: 今日の軌跡(オレンジ・白いふち)を地図に重ねる ===== */
let trkOn=LS.get('cn_trkv')!==false,TV0={d:null,n:0,xy:[]};
function trkNow(){let t=typeof TRK!=='undefined'?TRK:null;if(!t){const c=LS.get('cn_trk');if(c&&c.d===dkey())t=c}return t&&t.d===dkey()?t:null}
function drawTrk(P,inV){if(!trkOn||sim)return;const t=trkNow();if(!t||!t.c||t.c.length<6)return;
 if(TV0.d!==t.d||t.c.length<TV0.n){TV0={d:t.d,n:0,xy:[]}}
 for(let i=TV0.n;i+2<t.c.length;i+=3)TV0.xy.push({x:X(t.c[i+1]),y:Y(t.c[i]),t:t.c[i+2]});TV0.n=t.c.length-(t.c.length%3);
 const xy=TV0.xy,lz=hrOnF()&&t.l||[],isL=q=>lz.some(z=>q.t>=z[0]&&(z[1]==null||q.t<=z[1]));if(pos)xy.push({x:pos.x,y:pos.y,t:86399});const g=$('cv').getContext('2d');
 const L=f=>{g.beginPath();let pv=null;for(const q of xy){const vis=inV(q.x,q.y);if(pv&&(vis||inV(pv.x,pv.y))&&Math.hypot(q.x-pv.x,q.y-pv.y)<300&&(!f||f(q))){const a=P(pv.x,pv.y),b=P(q.x,q.y);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}pv=q}g.stroke()};
 g.lineCap='round';g.lineJoin='round';g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=6;L();g.strokeStyle='#ea580c';g.lineWidth=3;L();if(lz.length){g.strokeStyle='#0e9fbf';g.lineWidth=3.5;L(isL)}if(pos)xy.pop()} // β0.41: 昼休み中に走った分は水色(昼ナビを使うときだけ)
$('trkv').checked=trkOn;$('trkv').onchange=()=>{trkOn=$('trkv').checked;LS.set('cn_trkv',trkOn);render()};

/* ===== β0.31: 軌跡の保存(毎日自動)・一覧(☆・名前・削除・参考にする) =====
   端末の大きい保存場所(IndexedDB)に1日1本ずつ残す。☆なしは60日で自動削除(参考にしている軌跡は消さない) */
const TK_DAYS=60;let tdb=null;
function tdbOpen(){if(tdb)return Promise.resolve(tdb);return new Promise((ok,ng)=>{try{const r=indexedDB.open('kawapato',1);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('tracks'))d.createObjectStore('tracks',{keyPath:'id'})};r.onsuccess=()=>{tdb=r.result;ok(tdb)};r.onerror=()=>ng(r.error)}catch(e){ng(e)}})}
async function tdbDo(mode,fn){const d=await tdbOpen();return new Promise((ok,ng)=>{const tx=d.transaction('tracks',mode),st=tx.objectStore('tracks');let out;const r=fn(st);if(r)r.onsuccess=()=>{out=r.result};tx.oncomplete=()=>ok(out);tx.onerror=()=>ng(tx.error)})}
const tkAll=()=>tdbDo('readonly',st=>st.getAll()).then(a=>a||[]).catch(()=>[]),tkGet=id=>tdbDo('readonly',st=>st.get(id)).catch(()=>null),tkPut=o=>tdbDo('readwrite',st=>st.put(o)),tkDel=id=>tdbDo('readwrite',st=>st.delete(id));
const md=d=>String(d||''); // β0.39: 日付は年から(2026-12-15)
function tkKm(c){let m=0;for(let i=3;i+2<c.length;i+=3){const d=Math.hypot(X(c[i+1])-X(c[i-2]),Y(c[i])-Y(c[i-3]));if(d<300)m+=d}return m/1000}
/* その日の軌跡を保存(同じ日・同じコースならより長いほうで上書き。名前と☆はそのまま) */
async function tkSave(t){if(!t||!t.c||t.c.length<30)return;const cid=t.cid||idx.cur||'x',id=t.d+'_'+cid,o=await tkGet(id);
 const c=idx.list.find(x=>x.id===cid),cn=t.cn||(c&&c.name)||'';
 if(o&&o.c&&o.c.length>=t.c.length)return;
 await tkPut({id,d:t.d,cid,cn,name:o&&o.name||(cn?cn+' ':'')+md(t.d),star:!!(o&&o.star),c:t.c.slice(),km:tkKm(t.c)}).catch(()=>{})}
const refIds=()=>new Set(idx.list.map(c=>LS.get('cn_refid_'+c.id)).filter(Boolean));
async function tkInit(){try{for(const k of['cn_trk_prev','cn_trk']){const t=LS.get(k);if(t&&t.d&&t.d!==dkey())await tkSave(t)}
 const lim=Date.now()-TK_DAYS*864e5,rs=refIds();for(const o of await tkAll())if(!o.star&&!rs.has(o.id)&&new Date(o.d+'T12:00').getTime()<lim)await tkDel(o.id)}catch(e){}
 loadRef();renderTk()}
/* 参考の軌跡: コースごとに1本(cn_refid_コースID に軌跡のIDを入れる)。前の版の cn_ref_ も読めるように残す */
async function loadRef(){REF=null;const cid=idx.cur;let r=null,lab='';
 if(cid){const id=LS.get('cn_refid_'+cid);if(id){const o=await tkGet(id);if(o){r=o;lab=o.name}}if(!r){const old=LS.get('cn_ref_'+cid);if(old&&old.c){r=old;lab=old.d+'(前の版で保存)'}}}
 if(r&&r.c&&r.c.length>3){REF=[];for(let i=0;i+1<r.c.length;i+=3)REF.push({x:X(r.c[i+1]),y:Y(r.c[i])})}
 $('refI').textContent='このコースの参考の軌跡: '+(REF?lab:'なし');render()}
async function renderTk(){const box=$('tkL');if(!box)return;const t=trkNow();if(t&&working())await tkSave(t).catch(()=>{});
 let a=await tkAll();const rid=idx.cur&&LS.get('cn_refid_'+idx.cur);if(idx.cur)a=a.filter(o=>o.cid===idx.cur); // β0.33: いつも今のコースの軌跡だけ
 a.sort((x,y)=>x.d<y.d?1:x.d>y.d?-1:0);box.innerHTML='';
 if(!a.length){box.innerHTML='<div class="lab">保存された軌跡はまだありません(業務中に走ると、業務終了のときに自動で保存されます)</div>';return}
 for(const o of a){const d=document.createElement('div');d.className='crow';
  const st=document.createElement('button');st.type='button';st.className='star'+(o.star?' on':'');st.textContent=o.star?'★':'☆';st.setAttribute('aria-label','ブックマーク');
  st.onclick=async()=>{o.star=!o.star;await tkPut(o);renderTk()};
  const nm=document.createElement('b');nm.textContent=o.name;const inf=document.createElement('div');inf.className='lab';
  inf.textContent=md(o.d)+'・'+(o.cn||'')+'・約'+(o.km||0).toFixed(1)+' km'+(o.id===rid?'・参考にしています':'')+(o.star?'':'・☆なしは'+TK_DAYS+'日で自動削除');
  const cb=document.createElement('div');cb.className='cb';const B=(t,f)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=f;cb.appendChild(b)};
  B('名前を変える',async()=>{const v=prompt('軌跡の名前',o.name);if(v==null||!v.trim())return;o.name=v.trim();await tkPut(o);renderTk();loadRef()});
  if(o.id===rid)B('参考をやめる',()=>{LS.del('cn_refid_'+idx.cur);LS.del('cn_ref_'+idx.cur);renderTk();loadRef()});
  else B('参考にする',()=>{if(!idx.cur){alert('先にコースを選んでください');return}if(o.cid!==idx.cur&&!confirm('別のコース('+(o.cn||'?')+')の軌跡です。いま選んでいるコースの参考にしますか?'))return;
   LS.set('cn_refid_'+idx.cur,o.id);LS.del('cn_ref_'+idx.cur);renderTk();loadRef();$('msg').textContent='「'+o.name+'」を参考の軌跡にしました'});
  B('消す',async()=>{if(!confirm('「'+o.name+'」を消しますか?(元に戻せません)'))return;await tkDel(o.id);for(const c of idx.list)if(LS.get('cn_refid_'+c.id)===o.id)LS.del('cn_refid_'+c.id);renderTk();loadRef()});
  const hd=document.createElement('div');hd.className='tkh';hd.append(st,nm);d.append(hd,inf,cb);box.appendChild(d)}}

/* ===== β0.31: メモポイント(地図の長押しで追加。地図に表示、タップで見る・直す・消す。GPXで書き出し・読み込み) ===== */
let MEMO=(LS.get('cn_memo')||[]).map(m=>({...m,x:X(m.lo),y:Y(m.la)})),memoSel=null,memoEd=null,mvM=null,memOn=LS.get('cn_memv')!==false;
$('memv').checked=memOn;$('memv').onchange=()=>{memOn=$('memv').checked;LS.set('cn_memv',memOn);if(!memOn)closeMemo();render()};
const memoSave=()=>LS.set('cn_memo',MEMO.map(({id,la,lo,t,m,d})=>({id,la,lo,t,m,d})));
function drawMemo(P,inV,lbl){if(!memOn&&!mvM)return;const cc=curC(),hd=hrOnF()&&cc&&cc.cfg?cc.cfg.dm:null;const g=$('cv').getContext('2d');for(const q of MEMO){if(q===mvM||!inV(q.x,q.y))continue;const p=P(q.x,q.y),on=q===memoSel,H=on?22:17,F=on?1.3:1,C=q.id===hd?'#1f6fd1':'#dc2626'; // β0.37: 今のコースの昼ナビの行き先は青い旗
 g.lineCap='round';g.strokeStyle='#fff';g.lineWidth=5.5;g.beginPath();g.moveTo(p[0],p[1]);g.lineTo(p[0],p[1]-H);g.stroke();g.strokeStyle=C;g.lineWidth=2.5;g.beginPath();g.moveTo(p[0],p[1]);g.lineTo(p[0],p[1]-H);g.stroke();
 g.fillStyle=C;g.strokeStyle='#fff';g.lineWidth=1.5;g.lineJoin='round';g.beginPath();g.moveTo(p[0]+1,p[1]-H);g.lineTo(p[0]+1+19*F,p[1]-H+5.5*F);g.lineTo(p[0]+1,p[1]-H+11*F);g.closePath();g.fill();g.stroke();
 if(R<=800||on){const t=[...q.t];lbl([(t.length>8?t.slice(0,8).join('')+'…':q.t),p[0]+22*F,p[1]-H+10*F],q.id===hd?'#1e3a8a':'#991b1b')}}
 if(mvM){const cv=$('cv'),w=cv.clientWidth,h=cv.clientHeight,cx=w/2,cy=h/2; // 動かすモード: 真ん中の十字と、動かしている旗
  g.lineCap='round';g.strokeStyle='#fff';g.lineWidth=5;g.beginPath();g.moveTo(cx-18,cy);g.lineTo(cx+18,cy);g.moveTo(cx,cy-18);g.lineTo(cx,cy+18);g.stroke();
  g.strokeStyle='#111';g.lineWidth=2;g.beginPath();g.moveTo(cx-18,cy);g.lineTo(cx+18,cy);g.moveTo(cx,cy-18);g.lineTo(cx,cy+18);g.stroke();
  g.globalAlpha=.85;g.strokeStyle='#dc2626';g.lineWidth=2.5;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx,cy-22);g.stroke();g.fillStyle='#dc2626';g.beginPath();g.moveTo(cx+1,cy-22);g.lineTo(cx+25,cy-15);g.lineTo(cx+1,cy-8);g.closePath();g.fill();g.globalAlpha=1}}
function memoAt(w,k){if(!memOn)return null;let b=null,bd=24/k;for(const q of MEMO){const d=Math.hypot((q.x+8/k)-w.x,(q.y+11/k)-w.y);if(d<bd){bd=d;b=q}}return b} // 旗の布のあたりを指で押せばよい
function showMemo(m){memoSel=m;closeSel();$('mmT').textContent=m.t;$('mmM').textContent=m.m||'';vis('mmM',!!m.m);$('mmD').textContent=md(m.d)+(pos?'・ここから約'+fm(Math.hypot(m.x-pos.x,m.y-pos.y)):'');vis('mm',1);render()}
function closeMemo(){memoSel=null;vis('mm',0);render()}
function memoForm(m,at){memoEd={m,at};vis('meMv',!!m);$('meH').textContent=m?'メモを直す':'メモを追加';$('meT').value=m?m.t:'';$('meM').value=m?(m.m||''):'';$('meE').textContent='';vis('me',1);setTimeout(()=>$('meT').focus(),50)}
$('meOk').onclick=()=>{const t=$('meT').value.trim();if(!t){$('meE').textContent='ひとことを入れてください';return}const mm=$('meM').value.trim();
 if(memoEd.m){memoEd.m.t=t;memoEd.m.m=mm}else{const a=memoEd.at,o={id:Date.now().toString(36),la:a.la,lo:a.lo,t,m:mm,d:dkey(),x:X(a.lo),y:Y(a.la)};MEMO.push(o);memoSel=o}
 memoSave();vis('me',0);if(memoSel)showMemo(memoSel);renderMemoList();render()};
$('meNo').onclick=()=>vis('me',0);
/* β0.32: 旗の場所を動かす(地図を動かして真ん中の十字に合わせ「ここに決定」)。スライド・ピンチはそのまま使える */
$('meMv').onclick=()=>{const m=memoEd&&memoEd.m;if(!m)return;vis('me',0);memoSel=null;vis('mm',0);closeSel();mvM=m;follow=false;hold=true;vc={x:m.x,y:m.y};R=Math.min(R,400);vis('mvB',1);render()};
$('mvOk').onclick=()=>{const m=mvM;if(!m)return;const C=center();m.x=C.x;m.y=C.y;m.la=+(C.y/KY+43.22).toFixed(6);m.lo=+(C.x/KX+141.78).toFixed(6);mvM=null;vis('mvB',0);memoSave();showMemo(m);hold=true};
$('mvNo').onclick=()=>{const m=mvM;mvM=null;vis('mvB',0);if(m)showMemo(m);hold=true};$('meT').oninput=()=>{$('meE').textContent=''};
$('mmX').onclick=closeMemo;$('mmE').onclick=()=>{if(memoSel)memoForm(memoSel)};
$('mmDel').onclick=()=>{if(!memoSel||!confirm('このメモを消しますか?\n「'+memoSel.t+'」'))return;MEMO=MEMO.filter(q=>q!==memoSel);memoSave();closeMemo();renderMemoList()};
$('ssM').onclick=()=>{if(!sel)return;const la=+(sel.y/KY+43.22).toFixed(6),lo=+(sel.x/KX+141.78).toFixed(6);memoForm(null,{la,lo})};
$('ssMh').onclick=()=>{if(!pos){$('msg').textContent='現在地がまだ分かりません';return}memoForm(null,{la:+(pos.y/KY+43.22).toFixed(6),lo:+(pos.x/KX+141.78).toFixed(6)})};
function renderMemoList(){const box=$('mlL');if(!box)return;box.innerHTML='';if(!MEMO.length){box.innerHTML='<div class="lab">メモはまだありません(地図を長押しして「メモを追加」)</div>';return}
 for(const m of MEMO.slice().sort((a,b)=>a.d<b.d?1:-1)){const d=document.createElement('div');d.className='crow';const b=document.createElement('b');b.textContent=m.t;const i=document.createElement('div');i.className='lab';i.textContent=md(m.d)+(m.m?'・'+m.m:'');
  const cb=document.createElement('div');cb.className='cb';const B=(t,f)=>{const x=document.createElement('button');x.type='button';x.textContent=t;x.onclick=f;cb.appendChild(x)};
  B('地図で見る',()=>{follow=false;hold=true;vc={x:m.x,y:m.y};R=Math.min(R,400);showMemo(m);$('cv').scrollIntoView({block:'center'})});
  B('直す',()=>memoForm(m));B('消す',()=>{if(!confirm('このメモを消しますか?\n「'+m.t+'」'))return;MEMO=MEMO.filter(q=>q!==m);memoSave();if(memoSel===m)closeMemo();renderMemoList();render()});
  d.append(b,i,cb);box.appendChild(d)}}
const xe=t=>String(t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'})[c]);
$('mlOut').onclick=()=>{if(!MEMO.length){alert('書き出すメモがありません');return}
 const x='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="kawapato" xmlns="http://www.topografix.com/GPX/1/1">\n'+MEMO.map(m=>' <wpt lat="'+m.la+'" lon="'+m.lo+'"><name>'+xe(m.t)+'</name>'+(m.m?'<desc>'+xe(m.m)+'</desc>':'')+'<time>'+m.d+'T00:00:00Z</time><sym>Flag, Red</sym></wpt>').join('\n')+'\n</gpx>\n';
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([x],{type:'application/gpx+xml'}));a.download='kawapato_memo_'+dkey().replace(/-/g,'')+'.gpx';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)};
$('mlIn').onclick=()=>$('mlF').click();
$('mlF').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let n=0;try{const d=new DOMParser().parseFromString(await f.text(),'application/xml');if(d.querySelector('parsererror'))throw 0;
 for(const w of d.getElementsByTagName('wpt')){const la=+(+w.getAttribute('lat')).toFixed(6),lo=+(+w.getAttribute('lon')).toFixed(6),g=k=>{const e=w.getElementsByTagName(k)[0];return e?e.textContent.trim():''};
  const t=g('name')||'(名前なし)',m=g('desc')||g('cmt'),tm=g('time');if(!isFinite(la)||!isFinite(lo))continue;if(MEMO.some(q=>q.la===la&&q.lo===lo&&q.t===t))continue;
  MEMO.push({id:Date.now().toString(36)+n,la,lo,t,m,d:/^\d{4}-\d\d-\d\d/.test(tm)?tm.slice(0,10):dkey(),x:X(lo),y:Y(la)});n++}}catch(x){alert('GPXファイルを読めませんでした');return}
 memoSave();renderMemoList();render();alert(n+'件のメモを読み込みました')};
renderMemoList();
function saveProg(force){if(sim||lastS==null)return;if(!force&&svS!=null&&Math.abs(lastS-svS)<20)return;svS=lastS;LS.set('cn_prog',{d:dkey(),id:idx.cur,s:lastS,a:asked})}
function loadProg(){const p=LS.get('cn_prog');if(!p)return;if(p.d!==dkey()){LS.del('cn_prog');return}
 if(p.id===idx.cur&&segs.length&&p.s!=null){lastS=p.s;lastOn=ptAt(p.s);asked=!!p.a;svS=p.s;fresh=true}}
function resetReal(){LS.del('cn_prog');LS.del('cn_rest');svS=null;const z={pos:null,heading:null,ref:null,lastS:null,lastOn:null,on:false,near0:null,guard:false,asked:false};pend=null;fresh=false;
 resting=false;RST=null;$('rest').classList.toggle('on',!!(sim&&sim.paused));showRB(false);if(sim)sim.save=z;else restore(z)}
function dayCheck(){if(day===dkey())return;day=dkey();if(wid!=null&&!working())stopGps();resetReal();if(typeof btnState==='function')btnState();render()} // アプリを開いたとき・GPSを始めたときに確かめる
const saveIdx=()=>LS.set('cn_idx',idx),curC=()=>idx.list.find(c=>c.id===idx.cur),today=()=>dkey();
const esc=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const newId=()=>'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
/* ファイル名からコース名: course_A_summer → A夏 */
function autoName(src){const m=/^course_([A-Za-z0-9]+)_(summer|winter)$/i.exec(src);return m?m[1].toUpperCase()+(m[2].toLowerCase()==='summer'?'夏':'冬'):src}
function defCfg(src,name){return{v:3,u:diaDef(src,name,'u'),rest:'',dm:''}} // 昼の地点・行き先の初期値は持たない
/* 変換ツール(kawapato-conv)の GeoJSON → 端末に保存する形 */
function convGeo(gj){const out=[];
 for(const f of (gj&&gj.features)||[]){const g=f.geometry,p=f.properties||{};if(!g||g.type!=='LineString'||!g.coordinates||g.coordinates.length<2)continue;
  const k=p.kind==='connector'?'c':'l';if(k==='l'&&!(+p.speed_kmh>0))throw new Error('速度(speed_kmh)が入っていない古い形式です。変換ツールで出し直してください');
  out.push({k,cl:k==='l'?+p.class||null:null,sp:k==='l'?+p.speed_kmh:null,lv:p.level||null,n:p.name||'',c:g.coordinates.flatMap(q=>[+(+q[1]).toFixed(6),+(+q[0]).toFixed(6)])})}
 if(!out.some(o=>o.k==='l'))throw new Error('線が入っていません');
 const M=gj.meta||{},iss=(gj.issues||[]).filter(i=>i.level!=='info').map(i=>{const m=/(-?[\d.]+)\s*,\s*(-?[\d.]+)/.exec(i.location||'');return{level:i.level,kind:i.kind,message:i.message,lat:m?+m[1]:null,lon:m?+m[2]:null}});
 return{v:2,lines:out,meta:{label:M.label,total_km:M.total_km,total_hours:M.total_hours,km_by_class:M.km_by_class,counts:M.counts,end_gap_m:M.end_gap_m},issues:iss}}
function lenOf(D){let s=0,pv=null;for(const o of D.lines)for(let i=0;i<o.c.length;i+=2){const x=X(o.c[i+1]),y=Y(o.c[i]);if(pv)s+=Math.hypot(x-pv[0],y-pv[1]);pv=[x,y]}return s}
function parseGpx(txt){const d=new DOMParser().parseFromString(txt,'application/xml');if(d.querySelector('parsererror'))return[];
 const q=d.getElementsByTagName('wpt').length?'wpt':'rtept',out=[];
 for(const e of d.getElementsByTagName(q)){const la=parseFloat(e.getAttribute('lat')),lo=parseFloat(e.getAttribute('lon')),ne=e.getElementsByTagName('name')[0];if(isFinite(la)&&isFinite(lo))out.push([(ne&&ne.textContent.trim())||'(名称なし)',la,lo])}
 return out}
const toPts=a=>a.map(w=>({n:w[0],x:X(w[2]),y:Y(w[1])}));
function needZip(){if(window.JSZip)return Promise.resolve();return new Promise((ok,ng)=>{const s=document.createElement('script');s.src=JSZIP_URL;s.onload=ok;s.onerror=()=>ng(new Error('ZIPを開く部品を読み込めませんでした(電波の良い所でもう一度)'));document.head.appendChild(s)})}
/* 選んだファイル(ZIP または GeoJSON)を読む。ZIPはパスの最後のファイル名だけを見る */
async function readPick(f){const out={courses:[],gates:null,offs:null};
 if(/\.zip$/i.test(f.name)||/zip/.test(f.type)){await needZip();const z=await JSZip.loadAsync(f),es=[];z.forEach((p,e)=>{if(!e.dir)es.push([p,e])});
  for(const[p,e]of es){const parts=p.split('/'),nm=parts.pop();if(parts.includes('__MACOSX')||nm.startsWith('.'))continue;const lc=nm.toLowerCase();
   if(/^course_.*\.geojson$/.test(lc))out.courses.push({src:nm.replace(/\.geojson$/i,''),txt:await e.async('string')});
   else if(lc==='bridges_gates.gpx')out.gates=parseGpx(await e.async('string'));
   else if(lc==='offices.gpx')out.offs=parseGpx(await e.async('string'))}
  if(!out.courses.length)throw new Error('ZIPの中にコース(course_*.geojson)が見つかりませんでした')}
 else out.courses.push({src:f.name.replace(/\.[^.]*$/,''),txt:await f.text()});
 return out}
function saveC(c,o){if(!LS.set('cn_c_'+c.id,o.D))return false;c.src=o.src;c.v=2;c.date=today();c.km=Math.round(lenOf(o.D)/1000);c.ni=o.D.issues.length;
 if(!c.cfg||Array.isArray(c.cfg)||c.cfg.v!==3)c.cfg=defCfg(o.src,c.name);return true}
function head(){if(typeof diaRender==='function'&&typeof curDia==='function')try{diaRender()}catch(e){}const c=curC();$('cname').textContent=c?c.name+'('+c.km+' km)':'コースがまだありません';cpRender();if($('mnCur'))$('mnCur').textContent=c?'使用中: '+c.name+'('+c.km+' km)':''}
function renderList(){$('clist').innerHTML=idx.list.map(c=>'<div class="crow"><b>'+esc(c.name)+'</b> <span class="lab">'+c.km+' km・読込 '+c.date+'</span>'+(c.v!==2?' <span class="chip" style="color:var(--bad);font-size:12px">古い形式・要読み直し</span>':'')+(dbg&&c.ni?' <span class="chip" style="color:#f08c00;font-size:12px">⚠'+c.ni+'</span>':'')+(LS.get('cn_ref_'+c.id)?' <span class="lab">参考：'+LS.get('cn_ref_'+c.id).d+'</span>':'')+(c.id===idx.cur?' <span class="chip" style="color:var(--ok);font-size:12px">使用中</span>':'')+'<div class="cb">'+(c.id===idx.cur?'':'<button data-a="use" data-id="'+c.id+'">使う</button>')+'<button data-a="ren" data-id="'+c.id+'">名前変更</button><button data-a="rel" data-id="'+c.id+'">読み直し</button><button data-a="del" data-id="'+c.id+'">削除</button></div></div>').join('')||'<div class="lab">コースがまだありません</div>'}
function showList(v){if(v){renderList();if($('menu').classList.contains('hide'))mnOpen('c');else mnShow('c')}else if(!$('menu').classList.contains('hide'))mnClose()} // β0.33: コースの一覧はメニューのコースタブの中。コースを選んだらメニューを閉じて地図に戻る
function selectCourse(id){if(sim)stop();const c=idx.list.find(x=>x.id===id),D=c&&LS.get('cn_c_'+id);
 if(!D||D.v!==2){$('msg').textContent=D?'「'+c.name+'」は古い形式です。変換ツールのZIPで読み直してください':'このコースのデータが見つかりません。読み直してください';return false}
 if(resting&&RST&&RST.id!==id)clearRest();
 idx.cur=id;saveIdx();if(!c.cfg||Array.isArray(c.cfg)||c.cfg.v!==3){c.cfg=defCfg(c.src,c.name);saveIdx()}
 setCourse(D);diaRender();vc=null;if(!pos)fitAll();head();showList(false);render();return true}
/* コースの設定(運行ダイヤのときだけ時刻を直せる)。昼休憩を直したら、ほかのコースにも同じ時刻を使うか聞く */
function diaRender(){const c=curC(),k=diaK(),D=curDia();vis('cfgW',!!c);if(typeof hpRender==='function')hpRender();if(!c||!D)return;
 $('cfgH').textContent='このコースのダイヤ('+(k==='k'?'規定':'運行')+')';const ro=k==='k';
 $('c_st').value=D.st||'';$('c_en').value=D.en||'';const ln=!(D.ls&&D.le);$('c_ln').checked=ln;$('c_ls').value=ln?'':D.ls;$('c_le').value=ln?'':D.le;
 for(const id of['c_st','c_en','c_ls','c_le','c_ln'])$(id).disabled=ro||((id==='c_ls'||id==='c_le')&&ln);
 $('c_ld').textContent=ln?'':Math.round((hm(D.le)-hm(D.ls))/60)+'分';
 $('diaN').textContent=ro?'規定ダイヤは変更できません(設定 → 運用 → ダイヤ で「運行」にすると直せます)':'';
 $('rpL').textContent=typeof hiruOn==='function'&&hiruOn()?'昼ナビ開始地点':'昼休憩に入る地点'}
ids.forEach(id=>$(id).onchange=()=>{const c=curC();if(!c)return;
 if(id!=='c_rp'&&diaK()==='u'){const u={...(c.cfg.u||diaDef(c.src,c.name,'u'))},was=u.ls+'-'+u.le;u.st=$('c_st').value;u.en=$('c_en').value;
  if($('c_ln').checked){u.ls='';u.le=''}else if(id==='c_ln'){u.ls='12:00';u.le='13:00'}else{u.ls=$('c_ls').value;u.le=$('c_le').value}
  c.cfg={...c.cfg,u};
  if((id==='c_ls'||id==='c_le')&&u.ls&&u.le&&was!==u.ls+'-'+u.le){const o=idx.list.filter(x=>x!==c&&x.cfg&&x.cfg.u&&x.cfg.u.ls&&x.cfg.u.le);
   if(o.length&&confirm('ほかのコースも昼休憩を '+u.ls+'〜'+u.le+' にしますか?'))o.forEach(x=>{x.cfg={...x.cfg,u:{...x.cfg.u,ls:u.ls,le:u.le}}})}}
 if(id==='c_rp')c.cfg={...c.cfg,rest:$('c_rp').value};
 saveIdx();diaRender();updPlan();render()});
$('csetB').onclick=()=>mnOpen('c');
/* β0.40: メイン画面の下でコースを切り替える(業務中・試走中は切り替えない) */
function cpRender(){const sel=$('cpick');if(!sel)return;const L=idx.list,c=curC(),lock=working()||!!sim;
 vis('caddB',!L.length);vis('cpick',L.length&&!lock);vis('cpickL',L.length&&lock);
 sel.innerHTML='';for(const o of L){const e=document.createElement('option');e.value=o.id;e.textContent=o.name+'('+o.km+' km)';sel.appendChild(e)}
 if(c)sel.value=c.id;$('cpickT').textContent=c?c.name+'('+c.km+' km)':''}
$('cpick').onchange=()=>{const id=$('cpick').value;if(working()||sim){$('msg').textContent='業務中・試走中にはコースを変更できません';cpRender();return}
 if(id&&id!==idx.cur&&selectCourse(id))$('msg').textContent='コースを「'+curC().name+'」に切り替えました';else cpRender()};
$('cpickL').onclick=()=>{$('msg').textContent='業務中・試走中にはコースを変更できません'};
$('caddB').onclick=()=>mnOpen('c');
$('cadd').onclick=()=>{fmode={t:'add'};$('fl').value='';$('fl').click()};
$('clist').onclick=e=>{const b=e.target.closest('button');if(!b)return;const id=b.dataset.id,c=idx.list.find(x=>x.id===id);if(!c)return;
 if(b.dataset.a==='use')selectCourse(id);
 else if(b.dataset.a==='ren'){const n=prompt('コースの名前',c.name);if(n&&n.trim()){c.name=n.trim();saveIdx();head();renderList()}}
 else if(b.dataset.a==='rel'){fmode={t:'rel',id};$('fl').value='';$('fl').click()}
 else if(b.dataset.a==='del'&&confirm('「'+c.name+'」を削除しますか?(端末の中のコースデータが消えます)')){LS.del('cn_c_'+id);LS.del('cn_ref_'+id);{const R=LS.get('cn_hroad');if(R){for(const k in R)if(k.startsWith(id+'|'))delete R[k];LS.set('cn_hroad',R)}}idx.list=idx.list.filter(x=>x.id!==id);
  if(idx.cur===id){if(resting)clearRest();idx.cur=null;saveIdx();if(!idx.list.some(x=>x.v===2&&selectCourse(x.id))){setCourse(null);head()}}else saveIdx();showList(true);head()}};
$('fl').onchange=async e=>{const f=e.target.files[0];if(!f||!fmode)return;const m=fmode;$('lmsg').textContent='読み込み中…';
 try{const P=await readPick(f),bad=[],C=[];let extra='';
  for(const o of P.courses){try{C.push({src:o.src,name:autoName(o.src),D:convGeo(JSON.parse(o.txt))})}catch(x){bad.push(o.src+':'+(x.message||'読めません'))}}
  if(P.gates&&P.gates.length&&LS.set('cn_gates',P.gates)){W=P.gates;extra+='・橋樋門'+P.gates.length+'件'}
  if(P.offs&&P.offs.length&&LS.set('cn_offs',P.offs)){OFF=toPts(P.offs);extra+='・事務所'+P.offs.length+'件'}
  if(!C.length)throw new Error(bad.join(' / ')||'読み込めるコースがありませんでした');
  let done=[],upd=false;
  if(m.t==='rel'){const c=idx.list.find(x=>x.id===m.id);if(!c)return;const o=C.length===1?C[0]:C.find(x=>x.src===c.src||x.name===c.name);
   if(!o)throw new Error('ZIPの中に「'+c.name+'」に合うファイルが見つかりませんでした');
   if(!saveC(c,o))throw new Error('この端末では保存できませんでした');done.push(c);upd=c.id===idx.cur}
  else{const dup=C.filter(o=>idx.list.some(c=>c.name===o.name));
   const ow=!dup.length||confirm('次のコースはすでにあります。上書きしますか?\n'+dup.map(o=>o.name).join('、')+'\n(キャンセルすると、すでにあるコースはそのまま残し、新しいコースだけ追加します)');
   for(const o of C){let c=idx.list.find(x=>x.name===o.name),isNew=!c;if(c&&!ow)continue;if(isNew){c={id:newId(),name:o.name,cfg:null};idx.list.push(c)}
    if(!saveC(c,o)){if(isNew)idx.list=idx.list.filter(x=>x!==c);bad.push(o.name+':この端末では保存できませんでした');continue}
    done.push(c);if(c.id===idx.cur)upd=true}}
  saveIdx();const cur=curC();
  if(upd||!cur||cur.v!==2){if(!(upd&&selectCourse(idx.cur))&&done.length)selectCourse(done[0].id)}else buildPts();
  $('msg').textContent=(done.length?done.map(c=>c.name).join('、')+' を読み込みました'+extra:'')+(bad.length?'(読めなかったもの: '+bad.join(' / ')+')':'');
  $('lmsg').textContent='';renderList();render()}
 catch(x){$('lmsg').textContent='読み込めませんでした: '+(x&&x.message?x.message:'ZIP または GeoJSON を選んでください')}};
(()=>{const old=LS.get('cn_course');if(old&&old.length&&!idx.list.length){const id=newId();if(LS.set('cn_c_'+id,old)){idx.list.push({id,name:'コース1',date:today(),km:0,cfg:null});saveIdx();LS.del('cn_course')}}})();

/* ===== デバッグ表示 ===== */
const CN=['','①','②','③','④','⑤'];
function dbgInfo(){$('dbgI').classList.toggle('hide',!dbg);if(!dbg)return;if(!segs.length){$('dbgI').textContent='コースが選ばれていません';return}
 const km=[0,0,0,0,0,0];let con=0,gap=0;for(const q of segs){const d=Math.hypot(q.b.x-q.a.x,q.b.y-q.a.y);if(q.k==='c')con+=d;else{if(q.k==='g')gap+=d;km[q.cl||0]+=d}}
 const t=[];const f1=m=>(m/1000).toFixed(1);
 t.push('走行 '+f1(T)+' km('+[1,2,3,4,5].map(i=>CN[i]+f1(km[i])).join(' ')+(con?' 仮つなぎ'+f1(con):'')+')');
 t.push('うち線と線の空き '+f1(gap)+' km');t.push('速度どおりの時間 '+fH(TB));
 if(PL){t.push('業務 '+fHM(PL.st)+'〜'+fHM(PL.en)+'・ダイヤ '+(diaK()==='k'?'規定':'運行')+(PL.lun?'・昼休憩 '+fHM(PL.ls)+'〜'+fHM(PL.le):'・昼休憩なし'));
  if(PL.mode==='pt')t.push('午前: 倍率 '+PL.k1.toFixed(2)+'・コースを出る '+fHM(PL.dm)+'(行き '+Math.round(PL.g/60)+'分)\n午後: 倍率 '+PL.k2.toFixed(2)+'・コース再開 '+fHM(PL.ra)+'(戻り '+Math.round(PL.b/60)+'分)');
  else t.push('倍率 k ＝ '+PL.k.toFixed(2)+(PL.mode==='len'?'(昼の地点なし: 昼休憩の長さだけ引く)':''));
  if(PL.ov)t.push('今日はほかの地点から昼: 午後は '+fHM(PL.ov.ra)+' 再開・倍率 '+PL.ov.k2.toFixed(2))}
 else t.push('定刻: 時刻の設定が足りないため計算していません');
 t.push(RSP?'昼の地点: '+RSP.n+'('+(RSP.s/1000).toFixed(1)+' km)':'昼の地点: なし');
 if(META&&META.total_km)t.push('変換ツールの集計: '+(+META.total_km).toFixed(1)+' km・'+fH(META.total_hours*3600)+'(空きを含まない)');
 t.push('変換ツールの指摘: '+ISS.length+'件(地図に「!」で表示)');
 t.push('通過の判定範囲: 樋門 '+REST_R+'m・橋 '+REST_R*BR_MUL+'m・大橋 '+REST_R*BIG_MUL+'m(次のポイントは '+WP_R+'/'+WP_R*BR_MUL+'/'+WP_R*BIG_MUL+'m、地図に点線の円)');
 $('dbgI').textContent=t.join('\n')}
/* ===== 参考の軌跡(コースごとに1本。端末の中だけ) ===== */
let REF=null,refOn=LS.get('cn_refv')!==false;
$('refv').checked=refOn;$('refv').onchange=()=>{refOn=$('refv').checked;LS.set('cn_refv',refOn);render()};
const segMap=()=>{for(const b of $('mapseg').children)b.classList.toggle('on',b.dataset.v===MST)};segMap();
$('mapseg').onclick=e=>{const b=e.target.closest('button');if(!b)return;MST=b.dataset.v;LS.set('cn_map',MST);segMap();render()};
$('dbg').checked=dbg;vis('dbgX',dbg);$('dbg').onchange=()=>{dbg=$('dbg').checked;LS.set('cn_dbg',dbg);vis('dbgX',dbg);dbgInfo();renderList();if(typeof hkRender==='function'){hkRender();hlRender()}render()};
/* β0.36: ダイヤの切り替え(規定/運行)。デバッグモードに関係なくいつでも */
const segDia=()=>{for(const b of $('diaseg').children)b.classList.toggle('on',b.dataset.v===diaK())};segDia();
$('diaseg').onclick=e=>{const b=e.target.closest('button');if(!b)return;LS.set('cn_dia',b.dataset.v);segDia();diaRender();updPlan();render()};

/* ===== 起動 ===== */
if(LS.get('cn_cfgv')!==CFG_V){idx.list.forEach(c=>{c.cfg=defCfg(c.src,c.name)});saveIdx();LS.set('cn_cfgv',CFG_V)} // 初期値を直したときは一度だけ全コースを置き換える
head();if(!(idx.cur&&selectCourse(idx.cur))){if(!idx.list.some(x=>x.v===2&&selectCourse(x.id)))showList(true)}
(()=>{const r=LS.get('cn_rest'),rd=r&&r.t0?new Date(r.t0):null,rk=rd?rd.getFullYear()+'-'+f2(rd.getMonth()+1)+'-'+f2(rd.getDate()):'';loadProg();
 if(r&&rk===dkey()&&r.id===idx.cur&&segs.length){RST=r;resting=true;if(r.s!=null){lastS=r.s;lastOn=ptAt(r.s)}$('rest').classList.add('on')}else if(r)LS.del('cn_rest')})();

const TV='2026-12-22'; // β0.42: 道を外れたときの引き直しで現在地を送ることを追記
// 前の版: 2026-12-15b // 規約の版(β0.35: ルート計算で2点の座標を送ることを追記。β0.36: 機能の名前を出さない書き方に)。変えると全員に再同意の画面が出る
function showTerms(ro){$('terms').classList.remove('hide');$('tok').classList.toggle('hide',!!ro);$('tclose').classList.toggle('hide',!ro);$('tx').scrollTop=0}
$('tok').onclick=()=>{LS.set('cn_terms',TV);$('terms').classList.add('hide');if(working()&&lines.length)startGps()};
$('tclose').onclick=()=>$('terms').classList.add('hide');
$('tlink').onclick=e=>{e.preventDefault();showTerms(true)};
if(LS.get('cn_terms')!==TV)showTerms(false);
(()=>{const s=$('splash');let d=0;const out=()=>{if(d)return;d=1;s.classList.add('out');setTimeout(()=>s.remove(),500)};s.onclick=out;setTimeout(out,2000)})();
let wid=null,simT=null,wl=null;
async function lock(){try{wl=await navigator.wakeLock.request('screen')}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;dayCheck();if(wid!=null||simT)lock()});
/* ===== 業務(業務開始〜業務終了のあいだだけGPSを使い、日報を記録する) =====
   業務中の状態は日付つきで端末に保存。アプリを閉じても、同じ日なら開いたときに自動でGPSを再開する。日付が変わったら業務外 */
function btnState(){cpRender();const b=$('go');b.classList.remove('wk0','wk1','wk2');
 if(sim){b.classList.add('wk2');b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>試走終了'}
 else if(working()){b.classList.add('wk1');b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>業務終了'}
 else{b.classList.add('wk0');b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>業務開始'}
 $('sim').classList.toggle('hide',!!sim)} // 試走中は試走ボタンを隠す(一番後ろなので、ほかのボタンは動かない。試走終了ボタンが代わり)
function startGps(){if(wid!=null)return;if(!navigator.geolocation){$('msg').textContent='この端末ではGPSを使えません';return}
 $('msg').textContent='GPSの電波を待っています…';lock();startView();
 wid=navigator.geolocation.watchPosition(p=>{if(typeof npFeed==='function')npFeed(p.coords.latitude,p.coords.longitude,p.coords.accuracy,Date.now()); // 日報の記録(nippo.js)。試走中も裏で続ける
  if(sim)return; // 試走中は画面を試走に任せる
  $('msg').textContent='精度 約'+Math.round(p.coords.accuracy)+' m';
  setPos(X(p.coords.longitude),Y(p.coords.latitude),p.coords.heading!=null&&p.coords.speed>1?p.coords.heading:null)},
  e=>{$('msg').textContent=e.code==1?'位置情報が許可されていません。ブラウザの設定で許可してください':'位置を取得できません。屋外で再度お試しください'},{enableHighAccuracy:true,maximumAge:0,timeout:20000})}
function stopGps(){if(wid!=null)navigator.geolocation.clearWatch(wid);wid=null;if(!simT)try{wl&&wl.release()}catch(e){}}
/* β0.28: 業務外の現在地表示。地図に位置を出すだけで、進み具合・通過・日報には一切触らない */
function viewGps(){if(vw!=null||!navigator.geolocation){if(!navigator.geolocation)$('msg').textContent='この端末ではGPSを使えません';return}
 $('msg').textContent='現在地を探しています…';follow=true;vc=null;hold=false;
 vw=navigator.geolocation.watchPosition(p=>{if(working()||sim||wid!=null)return;
  const x=X(p.coords.longitude),y=Y(p.coords.latitude);
  if(p.coords.heading!=null&&p.coords.speed>1&&isFinite(p.coords.heading))heading=p.coords.heading;else if(pos&&Math.hypot(x-pos.x,y-pos.y)>6)heading=(Math.atan2(x-pos.x,y-pos.y)*180/Math.PI+360)%360;
  pos={x,y};$('msg').textContent='業務外：現在地のみ表示(精度 約'+Math.round(p.coords.accuracy)+' m)';render()},
  e=>{$('msg').textContent=e.code==1?'位置情報が許可されていません。ブラウザの設定で許可してください':'位置を取得できません。屋外で再度お試しください'},{enableHighAccuracy:true,maximumAge:5000,timeout:20000})}
function stopView(){if(vw!=null)navigator.geolocation.clearWatch(vw);vw=null}
function workStart(){dayCheck();stopView();if(!lines.length){$('msg').textContent='先にコースを読み込んでください';return}
 LS.set('cn_work',{d:dkey(),t0:Date.now()});if(typeof npWork==='function')npWork('start');startGps();btnState();render();if(typeof odoAsk==='function')odoAsk('s')}
function workEnd(auto){LS.del('cn_work');if(typeof npWork==='function')npWork('end');{const t=trkNow();if(t)tkSave(t).then(renderTk)}stopGps();if(resting)clearRest();showRB(false);
 $('msg').textContent='業務を終了しました。日報ボタンで今日の記録を見られます';btnState();render();if(!auto&&typeof odoAsk==='function')odoAsk('e')} // 自動で終了したときはメーターを聞かない
/* β0.24: 今日の記録をリセット(確認用)。業務中の印・進み具合・休憩・今日の日報を消す。コース・設定・前の日の日報は残す */
$('reset').onclick=()=>{if(!confirm('今日の記録をリセットしますか?\n(業務中の印・進み具合・休憩・今日の日報が消えます。元に戻せません)'))return;
 if(sim)stop();LS.del('cn_work');stopGps();resetReal();if(typeof npReset==='function')npReset();if(typeof hiruReset==='function')hiruReset();LS.del('cn_hday');LS.del('cn_hdone');updPlan();vis('stc',0);vis('wq',0);
 btnState();$('msg').textContent='今日の記録をリセットしました';render()};
/* 試走をやめる(業務中ならGPSと記録はそのまま続く)。試走前の実際の走行の状態に戻す */
function stop(){if(simT)clearInterval(simT);simT=null;$('sim').classList.remove('on');
 if(sim){restore(sim.save);sim=null;$('rest').classList.toggle('on',resting);$('msg').textContent='試走を終わりました'}
 if(!working())stopGps();else lock();if(wid==null&&!simT)try{wl&&wl.release()}catch(e){}
 btnState();render()}
/* 実際の走行の状態をまとめて退避・復元(試走は別の進み具合で動かす) */
function snap(){return{pos,heading,ref,lastS,lastOn,on,near0,guard,asked}}
function restore(o){({pos,heading,ref,lastS,lastOn,on,near0,guard,asked}=o)}
function simPause(v){sim.paused=v;$('rest').classList.toggle('on',v);$('msg').textContent=v?'試走：一時停止中(⏸ でつづきから再生)':'試走中(コースの再生。日報には記録しません)';render()}
function startView(){follow=true;vc=null;if(R>3200)R=400}
$('go').onclick=()=>{if(sim){stop();return} // 試走終了
 if(working()){if(confirm('業務を終了しますか?(GPSと日報の記録が止まります)'))workEnd();return}
 workStart()};
/* 試走=コースの再生。毎回事務所(コースの始め)から。実際の走行の進み具合・通った区間・休憩の状態には触らない */
$('sim').onclick=()=>{if(sim){stop();return}if(!lines.length){$('msg').textContent='先にコースを読み込んでください';return}
 sim={i:0,paused:false,save:snap(),dv:0,dvv:0};restore({pos:null,heading:null,ref:null,lastS:null,lastOn:null,on:false,near0:null,guard:false,asked:true});
 showRB(false);$('rest').classList.remove('on');lock();$('sim').classList.add('on');btnState();startView();
 const put=()=>{const n=flat.length-1,a=flat[Math.min(sim.i,n)],b=flat[Math.min(sim.i+1,n)];setPos(a.x,a.y,a===b?heading:(Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI+360)%360)};
 put();simPause(false);
 simT=setInterval(()=>{if(!sim||sim.paused)return;sim.i+=5;
  sim.dvv=Math.max(-20,Math.min(20,sim.dvv+(Math.random()-.5)*8));sim.dv+=sim.dvv;if(Math.abs(sim.dv)>1800){sim.dv=Math.sign(sim.dv)*1800;sim.dvv=-sim.dvv}if(sim.i>=flat.length-1){sim.i=flat.length-1;put();simPause(true);$('msg').textContent='試走：コースの終わり(事務所)に着きました';return}put()},800)};

/* 橋・樋門と事務所: ZIPで読み込んだもの(端末に保存)を優先し、なければ data/ から読む。
   β0.32: 現場メモ(notes.gpx)の仕組みはやめた(メモポイントに一本化) */
async function fetchGpx(url){try{const r=await fetch(url,{cache:'no-cache'});if(!r.ok)return[];return parseGpx(await r.text())}catch(e){return[]}}
(async()=>{const s=LS.get('cn_gates');if(s&&s.length)W=s;else{W=await fetchGpx('data/bridges_gates.gpx');if(!W.length)$('msg').textContent='橋・樋門データ(data/bridges_gates.gpx)を読み込めませんでした'}buildPts();render()})();
(async()=>{const s=LS.get('cn_offs');OFF=toPts(s&&s.length?s:await fetchGpx('data/offices.gpx'));render()})();
tkInit();btnState();if(working()&&lines.length&&LS.get('cn_terms')===TV)startGps(); // 業務中に閉じていたら、開いたときに自動で再開
setInterval(render,1000);setInterval(lunchCheck,5000);fitMap();
