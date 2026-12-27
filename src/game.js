import { LEVELS } from "./levels.js";

const $ = (s) => document.querySelector(s);
const canvas = $("#game");
const ctx = canvas.getContext("2d", { alpha: false });
const ui = {
  menu: $("#menu"), levelSelect: $("#level-select"), howto: $("#howto"),
  hud: $("#hud"), pause: $("#pause"), complete: $("#complete"),
  fail: $("#fail"), levelTitle: $("#level-title"), formula: $("#formula"),
  progress: $("#progress-fill"), progressText: $("#progress-text"),
  atoms: $("#atom-count"), lives: $("#lives"), message: $("#toast"),
  levelGrid: $("#level-grid"), nextButton: $("#next-level"),
  levelNameComplete: $("#complete-level"), score: $("#score"),
  touchLeft: $("#touch-left"), touchRight: $("#touch-right"),
};
const state = {
  screen: "menu", levelIndex: 0, progress: 0, lateral: 0, lateralV: 0,
  speed: 118, targetSpeed: 118, lives: 3, atoms: 0, totalAtoms: 0,
  score: 0, hitTimer: 0, invuln: 0, time: 0, lastTime: 0,
  input: 0, pointerInput: 0, particles: [], collected: new Set(),
  shake: 0, bests: JSON.parse(localStorage.getItem("droplab-bests") || "{}"),
  muted: false, width: 0, height: 0, dpr: 1, cameraY: 0, cameraX: 0
};
let activeLevel = null;
let sampledPath = [];
let pathSamples = [];
let audioCtx = null;

function resize() {
  const rect = canvas.getBoundingClientRect();
  state.width = Math.max(320, rect.width);
  state.height = Math.max(420, rect.height);
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(state.width * state.dpr);
  canvas.height = Math.round(state.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

function buildSamples(points) {
  const result = [];
  let dist = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    const steps = Math.max(2, Math.ceil(length / 8));
    for (let j = i === 0 ? 0 : 1; j <= steps; j++) {
      const t = j / steps;
      result.push({ x: a[0] + dx * t, y: a[1] + dy * t, tx: dx / length, ty: dy / length, s: dist + length * t });
    }
    dist += length;
  }
  return result;
}
function sampleAt(s) {
  let lo = 0, hi = pathSamples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pathSamples[mid].s < s) lo = mid + 1; else hi = mid;
  }
  const b = pathSamples[lo], a = pathSamples[Math.max(0, lo - 1)];
  const span = Math.max(.001, b.s - a.s);
  const t = Math.max(0, Math.min(1, (s - a.s) / span));
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const len = Math.hypot(tx, ty) || 1;
  return { x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, tx:tx/len, ty:ty/len, nx:-ty/len, ny:tx/len };
}
const worldPos = (s,l=0) => {
  const p=sampleAt(s);
  return {...p,x:p.x+p.nx*l,y:p.y+p.ny*l};
};
function toScreen(pos) {
  return {x:state.width*.5+(pos.x-state.cameraX),y:state.height*.43+(pos.y-state.cameraY)};
}
function tubePath() {
  ctx.beginPath();
  const first=sampledPath[0];
  ctx.moveTo(state.width*.5+first.x-state.cameraX,state.height*.43+first.y-state.cameraY);
  for(let i=1;i<sampledPath.length;i++){
    const p=sampledPath[i];
    ctx.lineTo(state.width*.5+p.x-state.cameraX,state.height*.43+p.y-state.cameraY);
  }
}
function roundedRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function drawBackground() {
  const g=ctx.createLinearGradient(0,0,0,state.height);
  g.addColorStop(0,"#091923");g.addColorStop(.5,"#102b38");g.addColorStop(1,"#07151f");
  ctx.fillStyle=g;ctx.fillRect(0,0,state.width,state.height);
  ctx.save();ctx.globalAlpha=.22;ctx.strokeStyle="#6eb7c2";ctx.lineWidth=1;
  const spacing=34,drift=(state.cameraY*.12)%spacing;
  for(let x=12;x<state.width;x+=spacing){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,state.height);ctx.stroke();}
  for(let y=-spacing;y<state.height+spacing;y+=spacing){ctx.beginPath();ctx.moveTo(0,y-drift);ctx.lineTo(state.width,y-drift);ctx.stroke();}
  ctx.restore();
  const haze=ctx.createRadialGradient(state.width*.5,state.height*.42,10,state.width*.5,state.height*.42,state.width*.72);
  haze.addColorStop(0,"rgba(90,177,190,.13)");haze.addColorStop(1,"rgba(5,18,26,0)");
  ctx.fillStyle=haze;ctx.fillRect(0,0,state.width,state.height);
}
function drawTube() {
  tubePath();ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
  ctx.shadowColor="rgba(74,210,231,.26)";ctx.shadowBlur=28;ctx.strokeStyle="#172f3c";ctx.lineWidth=164;ctx.stroke();
  ctx.shadowBlur=0;ctx.strokeStyle="#355a66";ctx.lineWidth=151;ctx.stroke();
  ctx.strokeStyle="#a6c5c7";ctx.lineWidth=137;ctx.stroke();
  const glass=ctx.createLinearGradient(state.width*.2,0,state.width*.8,state.height);
  glass.addColorStop(0,"rgba(236,255,255,.58)");glass.addColorStop(.45,"rgba(151,199,205,.8)");glass.addColorStop(1,"rgba(76,129,146,.85)");
  ctx.strokeStyle=glass;ctx.lineWidth=127;ctx.stroke();
  ctx.strokeStyle="rgba(230,255,255,.24)";ctx.lineWidth=116;ctx.stroke();
  ctx.setLineDash([3,13]);ctx.strokeStyle="rgba(60,133,149,.24)";ctx.lineWidth=2;ctx.stroke();ctx.setLineDash([]);
  ctx.restore();
  tubePath();ctx.save();ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="rgba(227,255,255,.48)";ctx.lineWidth=2.4;ctx.stroke();ctx.restore();
}
function drawChemistryDecor() {
  const formulas=["H₂O","NaCl","ΔT = iKm","I = V/R","τ = rF","O₂","H₂ + O₂"];
  ctx.save();ctx.font="italic 19px Georgia";ctx.fillStyle="rgba(189,230,235,.16)";
  for(let i=0;i<9;i++){
    const y=((i*190-state.cameraY*.34)%(state.height+160)+state.height+160)%(state.height+160)-60;
    ctx.fillText(formulas[i%formulas.length],i%2?state.width*.77:state.width*.18,y);
  }
  ctx.restore();
}
function drawHazard(h,t) {
  const q=toScreen(worldPos(h.s,h.l)),r=h.size;
  if(q.y < -100 || q.y > state.height+100 || q.x < -100 || q.x > state.width+100)return;
  ctx.save();ctx.translate(q.x,q.y);const pulse=.92+Math.sin(t*3+h.s)*.08;ctx.scale(pulse,pulse);
  if(h.type==="sand"){
    ctx.shadowColor="#e5b16e";ctx.shadowBlur=12;
    const g=ctx.createRadialGradient(-r*.2,-r*.2,2,0,0,r);
    g.addColorStop(0,"#ffe3aa");g.addColorStop(.5,"#d9a15e");g.addColorStop(1,"rgba(183,112,47,.18)");
    ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,r*1.15,r*.82,-.2,0,Math.PI*2);ctx.fill();
    ctx.shadowBlur=0;ctx.fillStyle="rgba(255,240,196,.7)";
    for(let i=0;i<18;i++){const a=i*2.4,rr=(i%4)*r*.16;ctx.fillRect(Math.cos(a)*rr,Math.sin(a)*rr,2,2);}
  }else if(h.type==="ice"||h.type==="slush"){
    ctx.shadowColor="#d8ffff";ctx.shadowBlur=18;
    const g=ctx.createRadialGradient(-r*.25,-r*.25,2,0,0,r);
    g.addColorStop(0,"#fff");g.addColorStop(.35,h.type==="ice"?"#dffaff":"#b9f2f5");g.addColorStop(1,"rgba(110,190,208,.28)");
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    ctx.shadowBlur=0;ctx.strokeStyle="rgba(255,255,255,.82)";ctx.lineWidth=2;
    for(let i=0;i<7;i++){const a=i*Math.PI/3.5;ctx.beginPath();ctx.moveTo(Math.cos(a)*5,Math.sin(a)*5);ctx.lineTo(Math.cos(a)*r*.75,Math.sin(a)*r*.75);ctx.stroke();}
  }else if(h.type==="heat"||h.type==="steam"){
    ctx.shadowColor="#ffab63";ctx.shadowBlur=22;
    const g=ctx.createRadialGradient(0,0,3,0,0,r);
    g.addColorStop(0,"#fff5cb");g.addColorStop(.4,h.type==="heat"?"#ffad65":"#e7e7d0");g.addColorStop(1,"rgba(243,91,62,.1)");
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
    ctx.shadowBlur=0;ctx.strokeStyle="rgba(255,244,204,.75)";ctx.lineWidth=2;
    for(let i=0;i<3;i++){ctx.beginPath();ctx.arc((i-1)*10,-7,8,Math.PI*1.1,Math.PI*1.95);ctx.stroke();}
  }else if(h.type==="gear"){
    ctx.shadowColor="#d69c57";ctx.shadowBlur=15;ctx.fillStyle="#875c37";ctx.rotate(t*.75+h.s*.01);
    for(let i=0;i<12;i++){ctx.save();ctx.rotate(i*Math.PI/6);roundedRect(-r*.14,-r*1.05,r*.28,r*.32,3);ctx.fill();ctx.restore();}
    ctx.beginPath();ctx.arc(0,0,r*.78,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#c6975e";ctx.beginPath();ctx.arc(0,0,r*.56,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#314b58";ctx.beginPath();ctx.arc(0,0,r*.2,0,Math.PI*2);ctx.fill();
  }else if(h.type==="electric"||h.type==="ion"||h.type==="gate"){
    ctx.shadowColor="#73e8ff";ctx.shadowBlur=22;ctx.strokeStyle="#83efff";ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(0,0,r*.68,0,Math.PI*2);ctx.stroke();ctx.rotate(-t*1.7);ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.moveTo(Math.cos(a)*r*.4,Math.sin(a)*r*.4);ctx.lineTo(Math.cos(a)*r*.9,Math.sin(a)*r*.9);}
    ctx.stroke();
    if(h.type==="ion"){ctx.fillStyle="#efffff";ctx.font="bold 18px sans-serif";ctx.textAlign="center";ctx.fillText("±",0,6);}
    else if(h.type==="gate"){ctx.fillStyle="#e8fbff";ctx.font="bold 10px sans-serif";ctx.textAlign="center";ctx.fillText("FIELD",0,4);}
    else{ctx.fillStyle="#efffff";ctx.font="bold 20px sans-serif";ctx.textAlign="center";ctx.fillText("ϟ",0,7);}
  }
  ctx.restore();
}
function drawAtom(atom,t,index) {
  if(state.collected.has("a"+index))return;
  const p=toScreen(worldPos(atom.s,atom.l));
  if(p.y < -70 || p.y > state.height+70)return;
  const pulse=1+Math.sin(t*4+index)*.12;
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(pulse,pulse);ctx.shadowColor="#7ff7e8";ctx.shadowBlur=18;ctx.fillStyle="#b5fff3";
  ctx.beginPath();ctx.arc(0,0,8,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
  ctx.strokeStyle="#e8fffb";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle="rgba(169,255,244,.7)";ctx.beginPath();ctx.moveTo(-20,0);ctx.lineTo(20,0);ctx.moveTo(0,-20);ctx.lineTo(0,20);ctx.stroke();ctx.restore();
}
function drawDrop(t) {
  const p=toScreen(worldPos(state.progress,state.lateral)),tilt=state.lateralV*.0017+Math.sin(t*6)*.025;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(tilt);
  if(state.invuln>0&&Math.floor(t*12)%2===0)ctx.globalAlpha=.45;
  ctx.shadowColor="#4deaff";ctx.shadowBlur=26;
  const g=ctx.createRadialGradient(-10,-12,2,0,0,26);
  g.addColorStop(0,"#fff");g.addColorStop(.16,"#d8ffff");g.addColorStop(.5,"#66d7f3");g.addColorStop(1,"#157cae");
  ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,21,25,0,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
  ctx.strokeStyle="rgba(255,255,255,.85)";ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(-5,-8,6,10,-.3,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle="rgba(255,255,255,.88)";ctx.beginPath();ctx.arc(-7,-9,3,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="rgba(13,79,113,.55)";ctx.beginPath();ctx.ellipse(0,10,10,5,0,0,Math.PI*2);ctx.fill();ctx.restore();
}
function drawGate(s,label,finish=false) {
  const a=toScreen(worldPos(s,0));if(a.y < -120 || a.y > state.height+120)return;
  ctx.save();ctx.translate(a.x,a.y);ctx.shadowColor=finish?"#8bffc9":"#83eaff";ctx.shadowBlur=24;
  ctx.fillStyle=finish?"rgba(111,255,190,.12)":"rgba(123,232,255,.10)";
  ctx.strokeStyle=finish?"#a4ffd4":"#b5f4ff";ctx.lineWidth=3;roundedRect(-55,-18,110,36,12);ctx.fill();ctx.stroke();ctx.shadowBlur=0;
  ctx.fillStyle=finish?"#c7ffe2":"#edffff";ctx.font="700 10px sans-serif";ctx.textAlign="center";ctx.fillText(label,0,4);ctx.restore();
}
function spawnParticles(x,y,color,count=12) {
  for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,v=25+Math.random()*125;state.particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.45+Math.random()*.55,max:.9,r:1.5+Math.random()*3,color});}
}
function drawParticles(dt) {
  for(let i=state.particles.length-1;i>=0;i--){
    const p=state.particles[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.985;p.vy*=.985;
    if(p.life<=0){state.particles.splice(i,1);continue;}
    ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
}
function startLevel(index) {
  state.levelIndex=Math.min(LEVELS.length-1,Math.max(0,index));activeLevel=LEVELS[state.levelIndex];
  sampledPath=activeLevel.path.map(([x,y])=>({x,y}));pathSamples=buildSamples(activeLevel.path);
  state.progress=20;state.lateral=0;state.lateralV=0;state.speed=118;state.targetSpeed=118;
  state.lives=3;state.atoms=0;state.totalAtoms=activeLevel.atoms.length;state.score=0;
  state.hitTimer=0;state.invuln=0;state.time=0;state.collected.clear();state.particles=[];
  state.cameraY=state.progress;state.cameraX=0;state.shake=0;showScreen("playing");
  ui.levelTitle.textContent=activeLevel.name;ui.formula.textContent=activeLevel.formula;updateHud();toast(activeLevel.briefing);playTone(520,.08);
}
function showScreen(name) {
  state.screen=name;
  if(name==="menu"){activeLevel=null;state.particles=[];state.pointerInput=0;state.input=0;}
  ui.menu.hidden=name!=="menu";ui.levelSelect.hidden=name!=="levels";ui.howto.hidden=name!=="howto";
  ui.hud.hidden=name!=="playing";ui.pause.hidden=name!=="pause";ui.complete.hidden=name!=="complete";ui.fail.hidden=name!=="fail";
  ui.touchLeft.hidden=name!=="playing";ui.touchRight.hidden=name!=="playing";
}
function renderLevelGrid() {
  ui.levelGrid.innerHTML="";
  LEVELS.forEach((level,i)=>{
    const unlocked=i===0||Number(localStorage.getItem("droplab-unlocked")||1)>=i+1;
    const card=document.createElement("button");card.className="level-card"+(unlocked?"":" locked");card.disabled=!unlocked;
    const number=document.createElement("span");number.className="level-no";number.textContent="LEVEL 0"+level.id;
    const title=document.createElement("strong");title.textContent=level.name;
    const formula=document.createElement("span");formula.className="level-formula";formula.textContent=level.formula;
    const status=document.createElement("span");status.className="level-state";status.textContent=unlocked?(state.bests[level.id]?"BEST "+state.bests[level.id]+" PTS":"READY"):"LOCKED";
    card.append(number,title,formula,status);card.addEventListener("click",()=>startLevel(i));ui.levelGrid.append(card);
  });
}
function updateHud() {
  ui.progress.style.width=Math.min(100,state.progress/activeLevel.length*100)+"%";
  ui.progressText.textContent=Math.floor(Math.min(100,state.progress/activeLevel.length*100))+"%";
  ui.atoms.textContent=state.atoms+"/"+state.totalAtoms;ui.lives.textContent="♥ ".repeat(state.lives).trim()||"—";
}
function toast(text) {
  ui.message.textContent=text;ui.message.classList.add("show");clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>ui.message.classList.remove("show"),1600);
}
function playTone(freq=440,duration=.08,type="sine") {
  if(state.muted)return;
  try{
    audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();
    if(audioCtx.state==="suspended")audioCtx.resume();
    const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type=type;
    osc.frequency.setValueAtTime(freq,audioCtx.currentTime);gain.gain.setValueAtTime(.055,audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);
    osc.connect(gain);gain.connect(audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+duration);
  }catch{}
}
function setSteer(v){state.input=Math.max(-1,Math.min(1,v));}
function bindButton(button,value) {
  const down=e=>{e.preventDefault();button.setPointerCapture?.(e.pointerId);setSteer(value);};
  const up=e=>{e.preventDefault();if(state.input===value)setSteer(0);};
  button.addEventListener("pointerdown",down);button.addEventListener("pointerup",up);
  button.addEventListener("pointercancel",up);button.addEventListener("lostpointercapture",up);
}
bindButton(ui.touchLeft,-1);bindButton(ui.touchRight,1);
canvas.addEventListener("pointerdown",e=>{
  if(state.screen!=="playing")return;canvas.setPointerCapture?.(e.pointerId);
  const x=e.clientX-canvas.getBoundingClientRect().left;state.pointerInput=Math.max(-1,Math.min(1,(x-state.width/2)/(state.width*.33)));
});
canvas.addEventListener("pointermove",e=>{
  if(state.screen!=="playing"||!canvas.hasPointerCapture?.(e.pointerId))return;
  const x=e.clientX-canvas.getBoundingClientRect().left;state.pointerInput=Math.max(-1,Math.min(1,(x-state.width/2)/(state.width*.33)));
});
canvas.addEventListener("pointerup",()=>state.pointerInput=0);canvas.addEventListener("pointercancel",()=>state.pointerInput=0);
window.addEventListener("keydown",e=>{
  if(["ArrowLeft","a","A"].includes(e.key))setSteer(-1);
  if(["ArrowRight","d","D"].includes(e.key))setSteer(1);
  if(e.key==="Escape"&&state.screen==="playing")pauseGame();
  if(e.key==="Escape"&&state.screen==="pause")resumeGame();
});
window.addEventListener("keyup",e=>{if(["ArrowLeft","a","A","ArrowRight","d","D"].includes(e.key))setSteer(0);});
$("#start-game").addEventListener("click",()=>startLevel(0));
$("#open-levels").addEventListener("click",()=>{renderLevelGrid();showScreen("levels");});
$("#levels-back").addEventListener("click",()=>showScreen("menu"));
$("#open-howto").addEventListener("click",()=>showScreen("howto"));
$("#howto-back").addEventListener("click",()=>showScreen("menu"));
$("#pause-button").addEventListener("click",pauseGame);$("#resume-game").addEventListener("click",resumeGame);
$("#restart-game").addEventListener("click",()=>startLevel(state.levelIndex));$("#quit-game").addEventListener("click",()=>showScreen("menu"));
$("#retry-level").addEventListener("click",()=>startLevel(state.levelIndex));$("#fail-menu").addEventListener("click",()=>showScreen("menu"));
ui.nextButton.addEventListener("click",()=>startLevel((state.levelIndex+1)%LEVELS.length));
$("#complete-menu").addEventListener("click",()=>{renderLevelGrid();showScreen("levels");});
$("#sound-toggle").addEventListener("click",()=>{state.muted=!state.muted;$("#sound-toggle").textContent=state.muted?"SOUND OFF":"SOUND ON";});
function pauseGame(){if(state.screen==="playing")showScreen("pause");}
function resumeGame(){if(state.screen==="pause")showScreen("playing");}
function update(dt) {
  if(state.screen!=="playing")return;
  state.time+=dt;state.invuln=Math.max(0,state.invuln-dt);state.hitTimer=Math.max(0,state.hitTimer-dt);
  const steer=Math.abs(state.input)>0?state.input:state.pointerInput;
  const grip=activeLevel.hazards.some(h=>h.type==="ice"&&Math.abs(h.s-state.progress)<65)?0.52:1;
  state.lateralV+=(steer*460*grip-state.lateralV*4.8)*dt;state.lateral+=state.lateralV*dt;
  if(state.lateral>51){state.lateral=51;state.lateralV=Math.min(0,state.lateralV);}
  if(state.lateral<-51){state.lateral=-51;state.lateralV=Math.max(0,state.lateralV);}
  const speedPenalty=state.hitTimer>0?0.48:1;state.speed+=(state.targetSpeed*speedPenalty-state.speed)*Math.min(1,dt*2.4);
  state.progress+=state.speed*dt;
  const player=worldPos(state.progress,state.lateral),screen=toScreen(player);
  state.cameraY+=(player.y-state.cameraY)*Math.min(1,dt*4.5);state.cameraX+=(player.x-state.cameraX)*Math.min(1,dt*4.5);
  activeLevel.hazards.forEach(h=>{
    const key="h"+h.s;if(state.collected.has(key)||Math.abs(h.s-state.progress)>17)return;
    if(Math.abs(h.l-state.lateral)<(h.size*.72+12)&&state.invuln<=0){
      state.collected.add(key);state.lives--;state.hitTimer=1.3;state.invuln=1.2;state.shake=.28;
      spawnParticles(screen.x,screen.y,"#ffb26d",22);playTone(145,.22,"sawtooth");
      toast(state.lives?"REACTION HIT — STABILISE!":"DROPLET UNSTABLE");updateHud();
      if(state.lives<=0){showScreen("fail");return;}
    }
  });
  if(state.screen!=="playing")return;
  activeLevel.atoms.forEach((a,i)=>{
    if(state.collected.has("a"+i)||Math.abs(a.s-state.progress)>18)return;
    if(Math.abs(a.l-state.lateral)<36){
      state.collected.add("a"+i);state.atoms++;state.score+=100;
      spawnParticles(screen.x,screen.y,"#9dffea",14);playTone(720,.1);updateHud();toast("+100 ATOM ENERGY");
    }
  });
  if(state.shake>0)state.shake=Math.max(0,state.shake-dt);
  if(state.progress>=activeLevel.length){
    const bonus=Math.max(0,state.lives*250+state.atoms*100+Math.round(Math.max(0,40-state.time)*8));
    const finalScore=state.score+bonus,old=Number(state.bests[activeLevel.id]||0);
    state.bests[activeLevel.id]=Math.max(old,finalScore);localStorage.setItem("droplab-bests",JSON.stringify(state.bests));
    localStorage.setItem("droplab-unlocked",String(Math.max(Number(localStorage.getItem("droplab-unlocked")||1),Math.min(LEVELS.length,state.levelIndex+2))));
    ui.levelNameComplete.textContent=activeLevel.name;ui.score.textContent=finalScore.toLocaleString();
    ui.nextButton.textContent=state.levelIndex===LEVELS.length-1?"PLAY AGAIN":"NEXT LEVEL";showScreen("complete");playTone(880,.25);
  }
}
function render(t,dt) {
  ctx.save();if(state.shake>0)ctx.translate((Math.random()-.5)*state.shake*20,(Math.random()-.5)*state.shake*20);
  drawBackground();
  if(activeLevel){
    drawChemistryDecor();drawTube();drawGate(18,"START / INTAKE");drawGate(activeLevel.length,"REACTION COMPLETE",true);
    activeLevel.hazards.forEach(h=>drawHazard(h,t));activeLevel.atoms.forEach((a,i)=>drawAtom(a,t,i));drawDrop(t);
    if(state.hitTimer>0){const p=toScreen(worldPos(state.progress,state.lateral));ctx.save();ctx.font="700 10px sans-serif";ctx.fillStyle="#ffd4ae";ctx.textAlign="center";ctx.fillText("STABILISING",p.x,p.y-42);ctx.restore();}
  }else{
    state.cameraX=0;state.cameraY=180;
    sampledPath=[{x:0,y:-300},{x:0,y:250},{x:125,y:450},{x:125,y:1050},{x:-80,y:1260},{x:-80,y:1900}];
    drawTube();
    const p={x:state.width*.5+Math.sin(t*.8)*4,y:state.height*.43+Math.sin(t*1.7)*5};
    ctx.save();ctx.translate(p.x,p.y);ctx.shadowColor="#63eaff";ctx.shadowBlur=28;
    const g=ctx.createRadialGradient(-7,-10,2,0,0,22);g.addColorStop(0,"white");g.addColorStop(.35,"#8feeff");g.addColorStop(1,"#126e9a");
    ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,17,22,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  drawParticles(dt);ctx.restore();
}
function frame(now) {
  const dt=Math.min(.033,Math.max(0,(now-state.lastTime)/1000||0));state.lastTime=now;
  update(dt);render(now/1000,dt);requestAnimationFrame(frame);
}
renderLevelGrid();showScreen("menu");requestAnimationFrame(frame);
