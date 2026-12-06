const express = require('express');
const http = require('http');
const os = require('os');
const QRCode = require('qrcode');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT || 3000);
app.use(express.static(path.join(__dirname, 'public')));
app.get('/host', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/api/info', async (_req, res) => {
  const ip = getLocalIP();
  const url = `http://${ip}:${PORT}`;
  try { res.json({ url, qr: await QRCode.toDataURL(url, { width: 250, margin: 1 }) }); }
  catch { res.json({ url, qr: null }); }
});
function getLocalIP() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) return n.address;
  return 'localhost';
}

const state = {
  title: 'Le Grand Quiz de Noël',
  participants: ['Théo', 'Emma', 'Bastien', 'Lola', 'Henri', 'Patricia'],
  questions: [],
  phase: 'setup', // setup | ready | reading | voting | results | break | finished
  index: -1,
  seconds: 45,
  deadline: null,
  votes: {}, // questionIndex -> participantName -> optionIndex
  connected: {}, // socketId -> participantName
  hostId: null,
  revealed: 0,
  breakAfter: [12, 24]
};
let timer = null;
let revealTimer = null;

function cleanQuestion(q) {
  return {
    theme: String(q.theme || 'Divers').slice(0, 80),
    text: String(q.text || '').slice(0, 500),
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 6).map((o, i) => ({
      text: String(o.text || '').slice(0, 300),
      author: String(o.author || state.participants[i] || '').slice(0, 60)
    }))
  };
}
function connectedNames() { return [...new Set(Object.values(state.connected))]; }
function currentVotes() { return state.votes[state.index] || {}; }
function counts() {
  const q = state.questions[state.index];
  if (!q) return [];
  return q.options.map((o, i) => ({ index: i, text: o.text, author: o.author, count: Object.values(currentVotes()).filter(v => v === i).length }));
}
function scoreBoard() {
  const scores = Object.fromEntries(state.participants.map(n => [n, 0]));
  for (const [questionIndex, voteSet] of Object.entries(state.votes)) {
    const q = state.questions[Number(questionIndex)];
    if (!q) continue;
    for (const optionIndex of Object.values(voteSet)) {
      const author = q.options[optionIndex]?.author;
      if (Object.prototype.hasOwnProperty.call(scores, author)) scores[author]++;
    }
  }
  return Object.entries(scores).map(([name, score]) => ({ name, score })).sort((a,b) => b.score-a.score || a.name.localeCompare(b.name));
}
function publicState(forHost = false, socketId = null) {
  const q = state.questions[state.index];
  const voted = socketId && state.connected[socketId] ? !!currentVotes()[state.connected[socketId]] || currentVotes()[state.connected[socketId]] === 0 : false;
  const base = {
    title: state.title, participants: state.participants, phase: state.phase,
    index: state.index, total: state.questions.length, seconds: state.seconds,
    deadline: state.deadline, connected: connectedNames(),
    voteCount: Object.keys(currentVotes()).length,
    myVoted: voted,
    question: q ? { theme: q.theme, text: q.text, options: q.options.map(o => ({ text: o.text, author: o.author })) } : null,
    revealed: state.revealed,
    breakAfter: state.breakAfter,
    scores: forHost ? scoreBoard() : null
  };
  if (forHost) base.results = counts();
  else if (state.phase === 'results' || state.phase === 'finished') base.results = counts().map(x => ({ index: x.index, text: x.text, count: x.count }));
  return base;
}
function broadcast() {
  for (const [id, name] of Object.entries(state.connected)) {
    io.to(id).emit('state', publicState(false, id));
  }
  if (state.hostId) io.to(state.hostId).emit('state', publicState(true));
}
function clearTimers() { if (timer) clearTimeout(timer); if (revealTimer) clearInterval(revealTimer); timer = null; revealTimer = null; }
function showResults() {
  if (state.phase !== 'voting') return;
  clearTimers(); state.phase = 'results'; state.deadline = null; state.revealed = 0;
  broadcast();
  revealTimer = setInterval(() => {
    if (state.phase !== 'results') return clearInterval(revealTimer);
    state.revealed++;
    if (state.revealed >= 6) { clearInterval(revealTimer); revealTimer = null; }
    broadcast();
  }, 850);
}
function openVoting() {
  if (state.phase !== 'reading') return;
  state.phase = 'voting';
  state.deadline = state.seconds > 0 ? Date.now() + state.seconds * 1000 : null;
  broadcast();
  if (state.seconds > 0) timer = setTimeout(showResults, state.seconds * 1000);
  maybeCloseWhenEveryoneVoted();
}
function startQuestion(index) {
  clearTimers();
  if (index >= state.questions.length) { state.phase = 'finished'; state.index = state.questions.length - 1; state.deadline = null; broadcast(); return; }
  state.index = index; state.votes[index] = state.votes[index] || {};
  state.phase = 'reading'; state.deadline = Date.now() + 5000; state.revealed = 0;
  broadcast();
  timer = setTimeout(openVoting, 5000);
}
function maybeCloseWhenEveryoneVoted() {
  if (state.phase !== 'voting') return;
  const online = connectedNames();
  if (online.length && online.every(name => Object.prototype.hasOwnProperty.call(currentVotes(), name))) showResults();
}
function adminOnly(socket, ack) {
  if (socket.id !== state.hostId) { if (ack) ack({ ok: false, error: 'Action réservée à l’organisateur.' }); return false; }
  return true;
}
io.on('connection', socket => {
  socket.emit('lobby', { participants: state.participants });
  socket.on('join', ({ role, name } = {}, ack) => {
    if (role === 'host') {
      if (state.hostId && state.hostId !== socket.id) { ack?.({ ok: false, error: 'Un écran organisateur est déjà connecté.' }); return; }
      state.hostId = socket.id; socket.join('host'); ack?.({ ok: true, state: publicState(true) }); broadcast(); return;
    }
    const chosen = String(name || '').trim();
    if (!state.participants.includes(chosen)) { ack?.({ ok: false, error: 'Choisis ton prénom dans la liste.' }); return; }
    if (Object.values(state.connected).includes(chosen)) { ack?.({ ok: false, error: 'Ce prénom est déjà connecté.' }); return; }
    state.connected[socket.id] = chosen; socket.join('players');
    ack?.({ ok: true, state: publicState(false, socket.id) }); broadcast();
  });
  socket.on('vote', (optionIndex, ack) => {
    const name = state.connected[socket.id];
    if (!name || state.phase !== 'voting') { ack?.({ ok: false, error: 'Le vote n’est pas ouvert.' }); return; }
    if (Object.prototype.hasOwnProperty.call(currentVotes(), name)) { ack?.({ ok: false, error: 'Ton vote est déjà validé.' }); return; }
    const q = state.questions[state.index];
    if (!Number.isInteger(optionIndex) || !q || optionIndex < 0 || optionIndex >= q.options.length) { ack?.({ ok: false, error: 'Réponse invalide.' }); return; }
    currentVotes()[name] = optionIndex;
    ack?.({ ok: true });
    if (state.hostId) io.to(state.hostId).emit('newVote', { optionIndex, author: q.options[optionIndex].author });
    broadcast(); maybeCloseWhenEveryoneVoted();
  });
  socket.on('host:setup', (payload, ack) => {
    if (!adminOnly(socket, ack)) return;
    const names = Array.isArray(payload.participants) ? payload.participants.map(x => String(x).trim()).filter(Boolean).slice(0, 12) : state.participants;
    const qs = Array.isArray(payload.questions) ? payload.questions.map(cleanQuestion).filter(q => q.text && q.options.length === 6 && q.options.every(o => o.text && o.author)) : [];
    if (names.length < 2) { ack?.({ ok: false, error: 'Il faut au moins deux participants.' }); return; }
    if (!qs.length) { ack?.({ ok: false, error: 'Ajoute au moins une question avec six réponses.' }); return; }
    state.participants = names; state.questions = qs; state.seconds = Math.max(0, Math.min(300, Number(payload.seconds) || 0));
    state.votes = {}; state.index = -1; state.phase = 'ready'; state.revealed = 0; state.breakAfter = [Math.ceil(qs.length/3), Math.ceil(qs.length*2/3)];
    ack?.({ ok: true }); broadcast();
  });
  socket.on('host:start', ack => { if (!adminOnly(socket, ack)) return; startQuestion(0); ack?.({ ok: true }); });
  socket.on('host:next', ack => {
    if (!adminOnly(socket, ack)) return;
    const completed = state.index + 1;
    if (state.breakAfter.includes(completed) && completed < state.questions.length) { clearTimers(); state.phase = 'break'; state.deadline = null; broadcast(); }
    else startQuestion(state.index + 1);
    ack?.({ ok: true });
  });
  socket.on('host:continue', ack => { if (!adminOnly(socket, ack)) return; startQuestion(state.index + 1); ack?.({ ok: true }); });
  socket.on('host:closeVote', ack => { if (!adminOnly(socket, ack)) return; showResults(); ack?.({ ok: true }); });
  socket.on('host:reveal', ack => { if (!adminOnly(socket, ack)) return; state.revealed = 6; broadcast(); ack?.({ ok: true }); });
  socket.on('host:reset', ack => { if (!adminOnly(socket, ack)) return; clearTimers(); state.phase = 'ready'; state.index = -1; state.votes = {}; state.deadline = null; state.revealed = 0; broadcast(); ack?.({ ok: true }); });
  socket.on('disconnect', () => {
    if (state.connected[socket.id]) { delete state.connected[socket.id]; broadcast(); maybeCloseWhenEveryoneVoted(); }
    if (state.hostId === socket.id) { state.hostId = null; }
  });
});
server.listen(PORT, '0.0.0.0', () => console.log(`Le Grand Quiz de Noël : http://localhost:${PORT}`));
