const socket = io();
const app = document.getElementById('app');
const statusEl = document.getElementById('connectionStatus');
const gate = document.getElementById('soundGate');
const enterBtn = document.getElementById('enterBtn');
const isHost = new URLSearchParams(location.search).has('host') || location.pathname === '/host';
let joined = false, currentState = null, selected = null, playerName = '', audioCtx = null, musicTimer = null, musicStep = 0;
let sounds = {}, musicOn = false, lastPhase = null, lastIndex = -1, lobbyNames = [...defaultNames];

const defaultNames = ['Théo','Emma','Bastien','Lola','Henri','Patricia'];
const promptList = [
['Talents / compétences','Qui pourrait devenir célèbre pour un talent complètement inutile ?'],
['Talents / compétences','Qui serait capable de gagner un concours sans avoir compris les règles ?'],
['Talents / compétences','Qui pourrait improviser un discours de mariage sans connaître les mariés ?'],
['Talents / compétences','Qui serait le meilleur pour négocier avec un extraterrestre ?'],
['Talents / compétences','Qui pourrait apprendre une compétence en regardant une seule vidéo ?'],
['Talents / compétences','Qui serait capable de transformer une corvée en activité officielle ?'],
['Célébrité / vie publique','Qui ferait le meilleur candidat à une élection improbable ?'],
['Célébrité / vie publique','Qui pourrait devenir influenceur sans jamais montrer son visage ?'],
['Célébrité / vie publique','Qui serait invité sur un plateau télé pour une raison absurde ?'],
['Célébrité / vie publique','Qui pourrait faire croire qu’il connaît personnellement une célébrité ?'],
['Célébrité / vie publique','Qui serait le plus à l’aise devant les paparazzis ?'],
['Célébrité / vie publique','Qui pourrait lancer une mode que personne n’avait demandée ?'],
['Survie / aventure','Qui survivrait le plus longtemps sur une île déserte ?'],
['Survie / aventure','Qui se perdrait avec un GPS et une carte ?'],
['Survie / aventure','Qui organiserait une expédition pour aller chercher le goûter ?'],
['Survie / aventure','Qui serait le premier à négocier avec un ours ?'],
['Survie / aventure','Qui réussirait à monter une tente… mais à l’envers ?'],
['Survie / aventure','Qui serait capable de se perdre pendant une chasse au trésor dans le salon ?'],
['Personnalité / comportement','Qui pourrait garder son calme au milieu d’un chaos total ?'],
['Personnalité / comportement','Qui dirait « je gère » juste avant que tout dérape ?'],
['Personnalité / comportement','Qui aurait toujours une théorie très élaborée sur tout ?'],
['Personnalité / comportement','Qui pourrait transformer une petite anecdote en saga de trois heures ?'],
['Personnalité / comportement','Qui serait le plus difficile à départager dans un concours de mauvaise foi ?'],
['Personnalité / comportement','Qui ferait semblant d’avoir compris pour ne pas interrompre ?'],
['Galères / situations improbables','Qui arriverait à se retrouver enfermé dehors en allant chercher le courrier ?'],
['Galères / situations improbables','Qui pourrait déclencher une alarme en préparant un sandwich ?'],
['Galères / situations improbables','Qui se présenterait à la mauvaise fête avec le plus d’assurance ?'],
['Galères / situations improbables','Qui pourrait rater un train alors qu’il est déjà dedans ?'],
['Galères / situations improbables','Qui aurait la meilleure excuse après avoir cassé quelque chose ?'],
['Galères / situations improbables','Qui pourrait se retrouver au centre d’un malentendu international ?'],
['Justice / situations compromettantes','Qui serait le plus mauvais menteur face à un détective privé ?'],
['Justice / situations compromettantes','Qui se dénoncerait tout seul en essayant de se défendre ?'],
['Justice / situations compromettantes','Qui pourrait convaincre un jury avec une explication totalement bancale ?'],
['Justice / situations compromettantes','Qui aurait le plus de chances de laisser un indice partout ?'],
['Justice / situations compromettantes','Qui serait capable de plaider coupable pour éviter une longue discussion ?']
];
const answerStyles = [
'Je dis que c’était prévu dans le programme officiel.',
'Je prends un air sérieux et j’attends que quelqu’un me donne un indice.',
'Je délègue à la personne qui a l’air la moins paniquée.',
'Je lance une réunion de crise avec un ordre du jour très flou.',
'Je disparais discrètement et je reviens avec des biscuits.',
'Je transforme l’incident en démonstration de mes talents de communication.'
];
function starterQuestions(names=defaultNames){
  return promptList.map(([theme,text],i)=>({theme,text,options:answerStyles.map((a,j)=>({text:a,author:names[j]||defaultNames[j]}))}));
}
function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(msg){const el=document.getElementById('toast');el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600);}

// A small original brass-and-percussion theme, generated locally with Web Audio.
function ensureAudio(){
  if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}
function note(freq, start, dur, type='sawtooth', gain=.035){
  const c=ensureAudio(), o=c.createOscillator(), g=c.createGain();
  o.type=type;o.frequency.setValueAtTime(freq,start);g.gain.setValueAtTime(.0001,start);g.gain.exponentialRampToValueAtTime(gain,start+.015);g.gain.exponentialRampToValueAtTime(.0001,start+dur);
  o.connect(g);g.connect(c.destination);o.start(start);o.stop(start+dur+.03);
}
function kick(t){const c=ensureAudio(),o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.setValueAtTime(115,t);o.frequency.exponentialRampToValueAtTime(42,t+.13);g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.2);}
function hat(t){const c=ensureAudio(),n=Math.floor(c.sampleRate*.045),b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type='highpass';f.frequency.value=7000;g.gain.value=.035;s.connect(f);f.connect(g);g.connect(c.destination);s.start(t);}
const melody=[659,784,988,784,880,784,659,587,659,784,880,1046,988,880,784,659];
function musicLoop(){if(!musicOn)return;const c=ensureAudio();const t=c.currentTime+.03;for(let i=0;i<4;i++){const at=t+i*.24;if(i===0||i===2)kick(at);hat(at+.08);if(i===0||i===2)note([110,130.81,146.83,123.47][Math.floor(musicStep/4)%4],at,.22,'triangle',.045);}for(let i=0;i<4;i++){const f=melody[(musicStep*4+i)%melody.length];note(f,t+i*.24,.19,'sawtooth',.025);note(f*1.25,t+i*.24,.16,'square',.009);}musicStep++;musicTimer=setTimeout(musicLoop,960);}
function startMusic(){try{ensureAudio();if(musicOn)return;musicOn=true;musicLoop();}catch(e){console.warn(e);}}
function stopMusic(){musicOn=false;if(musicTimer)clearTimeout(musicTimer);}
function jingle(kind='sparkle'){
  try{const c=ensureAudio(),t=c.currentTime+.02;const patterns={open:[784,988,1175,1568],close:[659,587,494],vote:[988,1175,1568],results:[523,659,784,1046,1318],break:[392,523,659,784],win:[784,988,1175,1568,1760]};(patterns[kind]||patterns.open).forEach((f,i)=>{note(f,t+i*.095,.34,'triangle',.065);note(f*2.01,t+i*.095,.23,'sine',.018);});for(let i=0;i<5;i++)hat(t+i*.07);}catch(e){}
}
enterBtn.addEventListener('click',()=>{startMusic();gate.classList.add('hidden');});
// Attempt immediately; browsers that block autoplay will keep the sound gate visible.
try{startMusic();}catch(e){}

function renderJoin(){
  app.innerHTML=`<section class="panel center"><p class="eyebrow">BIENVENUE À LA SOIRÉE</p><h1 class="title">Le Grand Quiz<br><span>de Noël</span></h1><p class="sub">Choisis ton prénom pour rejoindre la partie. Les réponses et le classement apparaîtront sur le grand écran.</p><div class="field" style="max-width:380px;margin:26px auto"><label>Qui joue ?</label><select id="playerSelect"><option value="">Choisir un prénom…</option>${lobbyNames.map(n=>`<option>${escapeHtml(n)}</option>`).join('')}</select></div><button id="joinBtn" class="btn gold big">Rejoindre le quiz</button></section>`;
  document.getElementById('joinBtn').onclick=()=>{playerName=document.getElementById('playerSelect').value;if(!playerName)return toast('Choisis ton prénom.');socket.emit('join',{role:'player',name:playerName},r=>{if(!r?.ok)return toast(r?.error||'Connexion impossible.');joined=true;currentState=r.state;renderPlayer(r.state);});};
}
function renderPlayer(s){
  if(!s)return;currentState=s;
  if(s.phase==='setup'||s.phase==='ready'&&s.index<0){app.innerHTML=`<section class="panel center"><p class="eyebrow">LE QUIZ VA BIENTÔT COMMENCER</p><h1 class="title">Bienvenue, <span>${escapeHtml(playerName)}</span> !</h1><p class="sub">Garde ton téléphone à portée de main. L'organisateur lance la première question.</p><div class="holly">❄ ✦ 🎄 ✦ ❄</div></section>`;return;}
  if(s.phase==='break'){app.innerHTML=`<section class="panel break-card"><div class="holly">☕ ❄ ☕</div><p class="eyebrow">PAUSE TECHNIQUE</p><h1 class="title">On reprend dans un instant !</h1><p class="sub">Profite de la pause, le suspense reste au chaud.</p></section>`;return;}
  if(s.phase==='finished'){app.innerHTML=`<section class="panel center"><p class="eyebrow">FIN DE LA PARTIE</p><h1 class="title">Merci d'avoir joué !</h1><p class="sub">Le classement final est affiché sur le grand écran.</p></section>`;return;}
  const q=s.question;
  if(!q){app.innerHTML='<section class="panel center">En attente de la prochaine question…</section>';return;}
  let content='';
  if(s.phase==='reading') content=`<div class="center"><p class="eyebrow">${escapeHtml(q.theme)} • QUESTION ${s.index+1}/${s.total}</p><div class="question">${escapeHtml(q.text)}</div><div class="countdown" id="playerCountdown">5</div><p class="sub">Prépare ta réponse…</p></div>`;
  else if(s.phase==='voting'){
    content=`<div class="row between"><span class="pill goldtxt">${escapeHtml(q.theme)}</span><span class="pill">QUESTION ${s.index+1}/${s.total}</span></div><h1 class="question">${escapeHtml(q.text)}</h1>`;
    if(s.myVoted) content+=`<div class="panel center"><div class="big-number">✓</div><h2 class="section-title">Vote validé !</h2><p class="sub">Ton choix est enregistré. Impossible de le modifier.</p></div>`;
    else content+=`<div class="options">${q.options.map((o,i)=>`<div class="option selectable ${selected===i?'selected':''}" data-option="${i}"><span class="letter">${String.fromCharCode(65+i)}</span><div><div class="option-text">${escapeHtml(o.text)}</div></div></div>`).join('')}</div><div class="center" style="margin-top:20px"><button id="validateVote" class="btn gold big" ${selected===null?'disabled':''}>Valider mon vote</button></div>`;
  } else if(s.phase==='results') content=`<div class="center"><p class="eyebrow">VOTE TERMINÉ</p><h1 class="title">Résultats en cours…</h1><p class="sub">Regarde le grand écran pour découvrir le verdict.</p><div class="big-number">${s.voteCount}</div><p class="small">vote(s) enregistré(s)</p></div>`;
  app.innerHTML=`<section class="panel">${content}</section>`;
  app.querySelectorAll('[data-option]').forEach(el=>el.onclick=()=>{if(s.myVoted)return;selected=Number(el.dataset.option);renderPlayer(s);});
  const val=document.getElementById('validateVote');if(val)val.onclick=()=>{if(selected===null)return;val.disabled=true;socket.emit('vote',selected,r=>{if(!r?.ok){toast(r?.error||'Vote non enregistré.');val.disabled=false;}else{selected=null;jingle('vote');}});};
}

function jsonStarter(){return JSON.stringify(starterQuestions(defaultNames),null,2);}
function renderHostSetup(){
  app.innerHTML=`<div class="grid"><section class="panel"><p class="eyebrow">ESPACE ORGANISATEUR</p><h1 class="title">Préparez<br><span>la soirée</span></h1><p class="sub">Configure les joueurs, le rythme et les questions. Tu peux modifier les 35 questions de démonstration directement dans le bloc JSON, ou remplacer tout le contenu en collant ton propre tableau.</p><div class="field"><label>Participants (séparés par des virgules)</label><input id="namesInput" value="${defaultNames.join(', ')}"></div><div class="field"><label>Durée du vote en secondes (0 = sans limite)</label><input id="secondsInput" type="number" min="0" max="300" value="45"></div><div class="field"><label>Questions et six propositions (JSON)</label><textarea id="questionsInput" spellcheck="false"></textarea></div><div class="small">Chaque question doit contenir : <code>theme</code>, <code>text</code> et six <code>options</code>, chacune avec <code>text</code> et <code>author</code>. Les réponses sont attribuées à leur auteur pour le classement final.</div><div class="host-actions"><button id="saveSetup" class="btn gold">Enregistrer la configuration</button><button id="downloadJson" class="btn ghost">Exporter le JSON</button><label class="btn ghost" for="importJson">Importer un JSON</label><input id="importJson" class="hidden" type="file" accept="application/json"></div></section>
  <section class="panel"><p class="eyebrow">CONNEXION DES TÉLÉPHONES</p><h2 class="section-title">Scanne le QR code</h2><p class="sub">Tous les téléphones doivent être connectés au même Wi-Fi que cet ordinateur.</p><div class="center"><img id="qrImage" class="qr" alt="QR code de connexion"><p id="joinUrl" class="small"></p></div><div class="divider"></div><h2 class="section-title">Ambiance sonore</h2><p class="sub">Ajoute éventuellement un petit son personnalisé pour chaque joueur. Le son associé à l'auteur d'une réponse retentira à chaque vote pour cette réponse. La musique et les jingles sont intégrés.</p><div id="soundInputs"></div><p class="small">Les fichiers audio restent sur cet ordinateur et ne sont pas envoyés aux téléphones.</p></section></div>`;
  document.getElementById('questionsInput').value=jsonStarter();
  document.getElementById('downloadJson').onclick=()=>downloadText('questions-quiz-noel.json',document.getElementById('questionsInput').value);
  document.getElementById('importJson').onchange=async e=>{const f=e.target.files[0];if(!f)return;document.getElementById('questionsInput').value=await f.text();};
  document.getElementById('saveSetup').onclick=()=>{
    let questions;try{questions=JSON.parse(document.getElementById('questionsInput').value);}catch(e){return toast('Le JSON contient une erreur de syntaxe.');}
    const participants=document.getElementById('namesInput').value.split(',').map(x=>x.trim()).filter(Boolean);
    const seconds=Number(document.getElementById('secondsInput').value);
    if(!Array.isArray(questions))return toast('Le JSON doit être un tableau de questions.');
    socket.emit('host:setup',{participants,seconds,questions},r=>{if(!r?.ok)return toast(r?.error||'Configuration invalide.');toast('Configuration enregistrée !');jingle('open');});
  };
  const soundInputs=document.getElementById('soundInputs');
  defaultNames.forEach(n=>{soundInputs.insertAdjacentHTML('beforeend',`<div class="sound-row"><label>${escapeHtml(n)}</label><input type="file" accept="audio/*" data-sound="${escapeHtml(n)}"></div>`);});
  soundInputs.querySelectorAll('[data-sound]').forEach(el=>el.onchange=()=>{const f=el.files[0];if(f)sounds[el.dataset.sound]=URL.createObjectURL(f);});
  fetch('/api/info').then(r=>r.json()).then(info=>{document.getElementById('qrImage').src=info.qr||'';document.getElementById('joinUrl').textContent=info.url;}).catch(()=>{});
}
function downloadText(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;a.click();URL.revokeObjectURL(a.href);}
function renderHost(s){
  currentState=s;
  if(!s||s.phase==='setup'){renderHostSetup();return;}
  if(s.phase==='ready'&&s.index<0){renderHostReady(s);return;}
  if(s.phase==='break'){renderHostBreak(s);return;}
  if(s.phase==='finished'){renderHostFinished(s);return;}
  const q=s.question;if(!q){renderHostReady(s);return;}
  let center='';
  if(s.phase==='reading')center=`<div class="center"><p class="eyebrow">${escapeHtml(q.theme)} • QUESTION ${s.index+1}/${s.total}</p><h1 class="question">${escapeHtml(q.text)}</h1><div class="countdown" id="hostCountdown">5</div><p class="sub">La question arrive…</p></div>`;
  if(s.phase==='voting')center=`<div class="row between"><span class="pill goldtxt">${escapeHtml(q.theme)}</span><span class="pill">QUESTION ${s.index+1}/${s.total}</span></div><h1 class="question">${escapeHtml(q.text)}</h1><div class="options">${q.options.map((o,i)=>`<div class="option"><span class="letter">${String.fromCharCode(65+i)}</span><div><div class="option-text">${escapeHtml(o.text)}</div><div class="author">${escapeHtml(o.author)}</div></div></div>`).join('')}</div><div class="timerbar"><span id="timerFill"></span></div><div class="row between"><div class="statline"><div class="stat"><label>Votes reçus</label><strong>${s.voteCount}</strong></div><div class="stat"><label>Joueurs connectés</label><strong>${s.connected.length}</strong></div></div><button id="closeVote" class="btn red">Clore le vote</button></div>`;
  if(s.phase==='results'){
    const results=s.results||[];
    center=`<div class="center"><p class="eyebrow">${escapeHtml(q.theme)} • QUESTION ${s.index+1}/${s.total}</p><h1 class="question">${escapeHtml(q.text)}</h1><p class="sub">Le verdict du public !</p></div><div class="wordcloud">${results.filter(x=>x.count>0&&x.index<s.revealed).map(x=>`<div class="word" style="font-size:${Math.min(38,20+x.count*5)}px">${escapeHtml(x.text)} <span class="count">${x.count}</span><small>${escapeHtml(x.author)}</small></div>`).join('')||'<p class="sub">Aucun vote pour le moment.</p>'}</div><div class="row between"><span class="pill">${s.voteCount} vote(s)</span><button id="revealAll" class="btn ghost">Tout révéler</button></div>`;
  }
  app.innerHTML=`<section class="panel"><div class="row between"><div><p class="eyebrow">LE GRAND QUIZ DE NOËL</p><h2 class="section-title">${s.phase==='voting'?'À vous de voter !':s.phase==='results'?'Les résultats':'Question en préparation'}</h2></div><span class="pill">ÉCRAN ORGANISATEUR</span></div>${center}<div class="divider"></div><div class="row between"><div class="player-list">${s.participants.map(n=>`<span class="player-chip ${s.connected.includes(n)?'done':''}">${escapeHtml(n)}</span>`).join('')}</div><span class="small">${s.connected.length} connecté(s)</span></div><div class="host-actions">${s.phase==='results'?'<button id="nextQuestion" class="btn gold">Question suivante →</button>':''}<button id="resetQuiz" class="btn ghost">Recommencer</button></div></section>`;
  document.getElementById('closeVote')?.addEventListener('click',()=>socket.emit('host:closeVote',()=>jingle('close')));
  document.getElementById('revealAll')?.addEventListener('click',()=>socket.emit('host:reveal'));
  document.getElementById('nextQuestion')?.addEventListener('click',()=>socket.emit('host:next',()=>jingle('open')));
  document.getElementById('resetQuiz')?.addEventListener('click',()=>{if(confirm('Recommencer le quiz depuis le début ?'))socket.emit('host:reset');});
  updateCountdown(s);
}
function getVoteAuthors(s){return {};}
function renderHostReady(s){
  app.innerHTML=`<div class="grid"><section class="panel"><p class="eyebrow">TOUT EST PRÊT</p><h1 class="title">Que le quiz<br><span>commence !</span></h1><div class="statline"><div class="stat"><label>Questions</label><strong>${s.total}</strong></div><div class="stat"><label>Joueurs connectés</label><strong>${s.connected.length}</strong></div></div><p class="sub">Les questions s'affichent 5 secondes avant l'ouverture du vote. Le vote se ferme automatiquement dès que tous les joueurs connectés ont validé leur choix, ou à la fin du chronomètre.</p><button id="startQuiz" class="btn gold big">Lancer le quiz 🎄</button></section><section class="panel center"><p class="eyebrow">LES JOUEURS SONT LÀ ?</p><div class="player-list" style="justify-content:center">${s.participants.map(n=>`<span class="player-chip ${s.connected.includes(n)?'done':''}">${escapeHtml(n)} ${s.connected.includes(n)?'✓':'·'}</span>`).join('')}</div><p class="small">Vert = connecté</p></section></div>`;
  document.getElementById('startQuiz').onclick=()=>socket.emit('host:start',()=>jingle('open'));
}
function renderHostBreak(s){app.innerHTML=`<section class="panel break-card"><div class="holly">☕ 🔔 ❄</div><p class="eyebrow">ENTRACTE DE NOËL</p><h1 class="title">Petite pause !</h1><p class="sub">Un moment pour souffler, remplir les verres et reprendre des forces.</p><button id="continueQuiz" class="btn gold big">Reprendre le quiz →</button></section>`;jingle('break');document.getElementById('continueQuiz').onclick=()=>socket.emit('host:continue',()=>jingle('open'));}
function renderHostFinished(s){
  const podium=s.scores||[];const order=[podium[1],podium[0],podium[2]].filter(Boolean);const classes=['second','first','third'];
  app.innerHTML=`<section class="panel center"><p class="eyebrow">LE GRAND FINAL</p><h1 class="title">Et le grand gagnant est…</h1><div class="podium">${order.map((p,i)=>`<div class="podium-item ${classes[i]}"><div class="rank">${i===1?'👑':i===0?'🥈':'🥉'}</div><h2>${escapeHtml(p.name)}</h2><strong>${p.score} point(s)</strong></div>`).join('')}</div><p class="sub">Merci à tous les participants !</p><button id="restart" class="btn gold">Rejouer</button></section>`;jingle('win');document.getElementById('restart').onclick=()=>socket.emit('host:reset');
}
function updateCountdown(s){
  const el=document.getElementById(isHost?'hostCountdown':'playerCountdown');
  if(el&&s.deadline){const n=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));el.textContent=n;}
  const fill=document.getElementById('timerFill');if(fill&&s.deadline&&s.seconds>0){const pct=Math.max(0,Math.min(100,(s.deadline-Date.now())/(s.seconds*1000)*100));fill.style.width=pct+'%';}
}
setInterval(()=>{if(currentState)updateCountdown(currentState);},200);

socket.on('lobby',data=>{if(data?.participants){lobbyNames=data.participants;if(!isHost&&!joined)renderJoin();}});
socket.on('connect',()=>{statusEl.textContent='Connecté';if(isHost){socket.emit('join',{role:'host'},r=>{if(!r?.ok){toast(r?.error||'Impossible de prendre la main.');return;}joined=true;currentState=r.state;renderHost(r.state);});}else renderJoin();});
socket.on('disconnect',()=>{statusEl.textContent='Déconnecté';toast('Connexion perdue. Reconnexion en cours…');});
socket.on('state',s=>{const old=lastPhase;currentState=s;if(isHost)renderHost(s);else if(joined)renderPlayer(s);if(s.phase!==old){if(s.phase==='voting')jingle('open');if(s.phase==='results')jingle('results');if(s.phase==='break')jingle('break');if(s.phase==='finished')jingle('win');lastPhase=s.phase;}if(s.index!==lastIndex){selected=null;lastIndex=s.index;}});
socket.on('newVote',data=>{if(!isHost)return;const src=sounds[data.author];if(src){const a=new Audio(src);a.volume=.9;a.play().catch(()=>{});}else jingle('vote');});
if(isHost){renderHostSetup();}else renderJoin();
