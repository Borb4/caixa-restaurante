import * as CFG from "./firebase-config.js";
const { firebaseConfig } = CFG;
const DONOS = (CFG.emailsDonos || [CFG.emailDono]).filter(Boolean).map(e => String(e).trim().toLowerCase());
import { criarBackend } from "./dados.js";
import { gerarXlsx } from "./planilha.js";
import { gerarPdfFiado, carregarLogoJpeg } from "./pdf.js";

/* ================= configuração padrão ================= */
const GRUPOS = {
  variavel: "Do dia a dia",
  fixo: "Fixo do mês",
  salario: "Salários",
  surpresa: "Imprevisto",
};
const GRUPO_ORDEM = ["variavel", "fixo", "salario", "surpresa"];
const FORMAS = { dinheiro: "Dinheiro", pix: "Pix", debito: "Débito", credito: "Crédito", vr: "Vale-refeição", cartao: "Cartão" };
const FORMAS_ENT = ["dinheiro", "pix", "debito", "credito", "vr"];
const FORMAS_SAI = ["dinheiro", "pix", "debito", "credito"];
// Taxa cobrada em cada forma de recebimento (%). Começa em zero: o dono coloca as taxas em Ajustes.
const TAXAS_PADRAO = { dinheiro: 0, pix: 0, debito: 0, credito: 0, vr: 0, cartao: 0 };
const CATS_PADRAO = {
  saida: [
    ["Bebidas", "variavel"], ["Salgados", "variavel"], ["Insumos do buffet", "variavel"], ["Carnes", "variavel"],
    ["Hortifruti", "variavel"], ["Produtos de limpeza", "variavel"], ["Gás", "variavel"], ["Embalagens e descartáveis", "variavel"],
    ["Taxas de cartão e apps", "variavel"], ["Aluguel", "fixo"], ["Energia", "fixo"], ["Água", "fixo"],
    ["Internet e telefone", "fixo"], ["Contador", "fixo"], ["Impostos e taxas", "fixo"],
    ["Conserto e manutenção", "surpresa"], ["Outros", "variavel"],
  ].map(([nome, grupo]) => ({ nome, grupo })),
  entrada: ["Vendas no balcão", "Buffet / almoço", "Marmitas", "Delivery e apps", "Eventos e encomendas", "Outros"],
};

/* ================= utilidades ================= */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const pad = n => String(n).padStart(2, "0");
const isoDate = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => isoDate(new Date());
const ym = d => d.getFullYear() + "-" + pad(d.getMonth() + 1);
const parseDay = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const addMonths = (mes, n) => { const [y, m] = mes.split("-").map(Number); return ym(new Date(y, m - 1 + n, 1)); };
const diasNoMes = mes => { const [y, m] = mes.split("-").map(Number); return new Date(y, m, 0).getDate(); };
const nomeMes = mes => { const [y, m] = mes.split("-").map(Number); const t = new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlS = c => (c < 0 ? "−" : "") + brl(Math.abs(c));
const brlCurto = c => { const v = c / 100; return v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }); };
const centsToInput = c => (c / 100).toFixed(2).replace(".", ",");
const soma = (arr, f = x => x.valor) => arr.reduce((a, x) => a + (f(x) || 0), 0);
const quem = email => String(email || "").split("@")[0];
function parseBRL(s, permitirZero = false) {
  s = String(s ?? "").trim().replace(/R\$|\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!isFinite(n) || n < 0 || (!permitirZero && n === 0)) return null;
  return Math.round(n * 100);
}
const diaLabel = d => d === today() ? "Hoje" : parseDay(d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2800); }
function show(id) { ["#v-loading", "#v-auth", "#v-verify", "#v-app"].forEach(v => ($(v).hidden = v !== id)); $("#tabs").hidden = id !== "#v-app"; }
function setSync(kind, text) { $("#sync").dataset.s = kind; $("#synctxt").textContent = text; }
function authError(e) {
  const c = (e && e.code) || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "E-mail ou senha incorretos.";
  if (c.includes("email-already-in-use")) return "Esse e-mail já tem conta. Toque em Entrar.";
  if (c.includes("weak-password")) return "Use uma senha com pelo menos 8 caracteres.";
  if (c.includes("invalid-email")) return "Esse e-mail não parece válido.";
  if (c.includes("too-many-requests")) return "Muitas tentativas. Espere alguns minutos.";
  if (c.includes("network")) return "Sem internet. Confira a conexão.";
  if (c.includes("popup-closed") || c.includes("cancelled-popup")) return "A janela do Google foi fechada antes de terminar.";
  if (c.includes("unauthorized-domain")) return "Este endereço ainda não foi autorizado no Firebase (veja o passo 5 do LEIA-ME).";
  if (c.includes("operation-not-allowed")) return "O login com Google ainda não foi ativado no Firebase.";
  if (c.includes("account-exists-with-different-credential")) return "Esse e-mail já tem conta com senha. Entre com e-mail e senha.";
  return "Não deu certo. Tente de novo.";
}
const writeErr = e => toast(e && e.code === "permission-denied" ? "Você não tem permissão para isso." : "Não foi possível salvar. Tente de novo.");

// Botão que pede um segundo toque para confirmar (sem janelas de confirmação).
const pend = new Map();
function confirmThen(btn, key, fn, txt = "Toque de novo para confirmar") {
  if (pend.has(key)) { clearTimeout(pend.get(key).t); pend.delete(key); fn(); return; }
  const orig = btn.textContent;
  btn.classList.add("confirm"); btn.textContent = txt;
  pend.set(key, { t: setTimeout(() => { pend.delete(key); btn.classList.remove("confirm"); btn.textContent = orig; }, 3500) });
}

/* ================= estado ================= */
const S = {
  be: null, user: null, dono: false, tab: "hoje", mes: ym(new Date()),
  hoje: [], tx: [], sal: [], contas: [], fixos: [], equipe: [], fechamentos: [],
  cats: null, acesso: null, taxasDoc: null, backupDoc: null, devedores: [], pronto: {}, unsubs: {}, inline: null, filtro: "todos",
};
const cats = () => {
  const c = S.cats || {};
  return {
    saida: Array.isArray(c.saida) && c.saida.length ? c.saida : CATS_PADRAO.saida,
    entrada: Array.isArray(c.entrada) && c.entrada.length ? c.entrada : CATS_PADRAO.entrada,
  };
};
const taxas = () => ({ ...TAXAS_PADRAO, ...((S.taxasDoc && S.taxasDoc.valores) || {}) });
const fmtPct = n => (Math.round(n * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
// Perda com taxas: para cada forma, valor recebido × taxa ÷ 100.
function calcPerda(entradas) {
  const tx = taxas();
  const linhas = FORMAS_ENT.concat(entradas.some(t => t.forma === "cartao") ? ["cartao"] : []).map(f => {
    const bruto = soma(entradas.filter(t => (t.forma || "dinheiro") === f));
    const perda = Math.round(bruto * (tx[f] || 0) / 100);
    return { f, bruto, taxa: tx[f] || 0, perda, liquido: bruto - perda };
  });
  const bruto = soma(linhas, l => l.bruto), perda = soma(linhas, l => l.perda);
  return { linhas, bruto, perda, pct: bruto ? perda / bruto * 100 : 0 };
}
const grupoDaCat = nome => (cats().saida.find(c => c.nome === nome) || {}).grupo || "variavel";

/* ================= início ================= */
const be = S.be = await criarBackend(firebaseConfig);

if (be.modo === "demo") {
  $("#demoBox").hidden = false;
  $("#btnDemoReset").hidden = false;
  $$("#demoBox [data-papel]").forEach(b => b.addEventListener("click", () => be.trocarPapel(b.dataset.papel)));
  $("#btnDemoReset").addEventListener("click", e => confirmThen(e.currentTarget, "reset", () => { be.apagarTudo(); toast("Dados de demonstração apagados"); }));
}

be.onUser(user => {
  pararTudo();
  if (!user) { show("#v-auth"); return; }
  if (!user.emailVerified) { $("#vEmail").textContent = user.email; $("#vMsg").textContent = ""; show("#v-verify"); return; }
  entrar(user);
});

function entrar(user) {
  S.user = user;
  S.dono = be.modo === "demo" ? !!user.demoDono : DONOS.includes(user.email);
  document.body.dataset.papel = S.dono ? "dono" : "func";
  $("#who").textContent = (S.dono ? "Acesso total · " : "Funcionário · ") + quem(user.email);
  $("#deniedEmail").textContent = user.email;
  $("#contaInfo").textContent = `Conectado como ${user.email} (${S.dono ? "dono" : "funcionário"}).`;
  $$("#demoBox [data-papel]").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.papel === "dono") === S.dono)));
  $$("[data-dono]").forEach(el => (el.hidden = !S.dono));
  $("#pPessoas").hidden = !S.dono;
  $$("#t-ajustes .panel").forEach(p => { if (p.querySelector("#catSaida,#catEntrada,#taxasLista,#bkUltimo")) p.hidden = !S.dono; });
  if (!S.dono && (S.tab === "mes" || S.tab === "contas")) S.tab = "hoje";
  show("#v-app");
  irPara(S.tab);
  iniciarSync();
}

/* ================= sincronização ================= */
function pararTudo() {
  Object.values(S.unsubs).forEach(u => u && u());
  S.unsubs = {}; S.pronto = {};
  Object.assign(S, { hoje: [], tx: [], sal: [], contas: [], fixos: [], equipe: [], fechamentos: [], devedores: [], cats: null, acesso: null, taxasDoc: null });
}
function onErro(e) {
  if (e && e.code === "permission-denied") { $("#denied").hidden = false; setSync("warn", "Sem acesso"); }
  else setSync("warn", "Sincronização parada. Feche e abra o app.");
}
function meta(m) {
  if (m.pending) setSync("busy", navigator.onLine ? "Salvando…" : "Offline: salvo no aparelho");
  else if (!m.fromCache) setSync("ok", be.modo === "demo" ? "Demonstração" : "Sincronizado");
  else if (!navigator.onLine) setSync("warn", "Offline");
}
function ouvir(nome, unsubFn) { S.unsubs[nome]?.(); S.unsubs[nome] = unsubFn; }
function cb(campo) {
  return (docs, m) => { S[campo] = docs; S.pronto[campo] = true; if (!m.fromCache || docs.length) $("#denied").hidden = true; meta(m); render(); };
}
let diaAtual = today();
function assinarHoje() {
  diaAtual = today();
  const am = new Date(); am.setDate(am.getDate() + 1);
  ouvir("hoje", be.watchRange("lancamentos", "data", diaAtual, isoDate(am), cb("hoje"), onErro));
}
function assinarMes() {
  if (!S.dono) return;
  const de = addMonths(S.mes, -1) + "-01", ate = addMonths(S.mes, 1) + "-01";
  S.pronto.tx = S.pronto.sal = false;
  ouvir("tx", be.watchRange("lancamentos", "data", de, ate, cb("tx"), onErro));
  ouvir("sal", be.watchRange("salarios", "data", de, ate, cb("sal"), onErro));
}
function iniciarSync() {
  assinarHoje();
  ouvir("cats", be.watchDoc("config", "categorias", (d, m) => { S.cats = d; meta(m); render(); }, onErro));
  ouvir("acesso", be.watchDoc("config", "acesso", (d, m) => { S.acesso = d; S.pronto.acesso = !m.fromCache; render(); }, onErro));
  ouvir("taxas", be.watchDoc("config", "taxas", (d, m) => { S.taxasDoc = d; meta(m); render(); }, onErro));
  ouvir("devedores", be.watchCol("devedores", cb("devedores"), onErro));
  ouvir("fech", be.watchRecentes("fechamentos", "data", 31, cb("fechamentos"), onErro));
  if (S.dono) {
    assinarMes();
    ouvir("contas", be.watchCol("contas", cb("contas"), onErro));
    ouvir("fixos", be.watchCol("fixos", cb("fixos"), onErro));
    ouvir("equipe", be.watchCol("funcionarios", cb("equipe"), onErro));
    ouvir("backup", be.watchDoc("config", "backup", (d, m) => { S.backupDoc = d; S.pronto.backup = !m.fromCache; render(); }, onErro));
  }
}
// Vira o dia com o app aberto: troca a lista de "hoje".
setInterval(() => { if (S.user && today() !== diaAtual) { assinarHoje(); if (!$("#fc-data").dataset.mexeu) $("#fc-data").value = today(); } }, 60000);
window.addEventListener("online", () => setSync("busy", "Reconectando…"));
window.addEventListener("offline", () => setSync("warn", "Offline: o que lançar fica salvo e sobe depois"));

/* ================= navegação ================= */
const TITULOS = { hoje: "Hoje", mes: "Resumo do mês", contas: "Contas e salários", devedores: "Devedores (fiado)", caixa: "Fechar caixa", ajustes: "Ajustes" };
function irPara(tab) {
  S.tab = tab;
  $$(".tab").forEach(t => (t.hidden = t.dataset.tab !== tab));
  $$("#tabs [data-go]").forEach(b => (b.getAttribute("data-go") === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("#pageTitle").textContent = TITULOS[tab];
  render();
  window.scrollTo({ top: 0 });
}
$$("#tabs [data-go]").forEach(b => b.addEventListener("click", () => irPara(b.dataset.go)));
function mudarMes(n) { S.mes = addMonths(S.mes, n); S.tx = []; S.sal = []; S.inline = null; assinarMes(); render(); }
$("#prev").addEventListener("click", () => mudarMes(-1));
$("#next").addEventListener("click", () => mudarMes(1));
$("#cprev").addEventListener("click", () => mudarMes(-1));
$("#cnext").addEventListener("click", () => mudarMes(1));

/* ================= desenho da tela ================= */
function render() {
  if (!S.user) return;
  if (S.tab === "hoje") renderHoje();
  if (S.tab === "mes") renderMes();
  if (S.tab === "contas") renderContas();
  if (S.tab === "caixa") renderCaixa();
  if (S.tab === "devedores") renderDevedores();
  if (S.tab === "ajustes") renderAjustes();
}

function salComoTx(s) {
  return { ...s, id: "sal:" + s.id, tipo: "saida", grupo: "salario", categoria: "Salários", descricao: (s.tipo === "vale" ? "Vale · " : "Salário · ") + s.nome, _sal: true };
}
function txItem(t) {
  const g = t.tipo === "saida" ? (t.grupo || "variavel") : null;
  const chips = t.descricao ? [`<span class="chip">${esc(t.categoria)}</span>`] : [];
  if (g && g !== "variavel" && !t._sal) chips.push(`<span class="chip g-${g}">${esc(GRUPOS[g])}</span>`);
  if (t.forma) chips.push(`<span class="chip">${esc(FORMAS[t.forma] || t.forma)}</span>`);
  if (t.devedorId && t.categoria !== "Fiado recebido") chips.push(`<span class="chip">Fiado</span>`);
  if (t.autor) chips.push(`<span class="muted small">por ${esc(quem(t.autor))}</span>`);
  return `<button type="button" class="tx" data-tx="${esc(t.id)}"><div><div class="desc">${esc(t.descricao || t.categoria)}</div><div class="meta">${chips.join("")}</div></div><span class="val ${t.tipo === "entrada" ? "pos" : "neg"}">${t.tipo === "entrada" ? "+" : "−"}${brl(t.valor)}</span></button>`;
}
function listaPorDia(list, vazio) {
  const groups = {};
  list.forEach(t => (groups[t.data] ||= []).push(t));
  const days = Object.keys(groups).sort().reverse();
  if (!days.length) return `<div class="empty">${vazio}</div>`;
  return days.map(d => {
    const items = groups[d].sort((a, b) => (b.criadoEm?.seconds || 9e12) - (a.criadoEm?.seconds || 9e12));
    const net = soma(items, t => (t.tipo === "entrada" ? t.valor : -t.valor));
    return `<div class="day"><div class="day-h"><span>${esc(diaLabel(d))}</span><span class="num ${net < 0 ? "neg" : "pos"}">${net < 0 ? "−" : "+"}${brl(Math.abs(net))}</span></div>${items.map(txItem).join("")}</div>`;
  }).join("");
}
const carregando = `<div class="empty">Carregando…</div>`;

/* ---------- Hoje ---------- */
function renderHoje() {
  const list = S.hoje.filter(t => t.data === today());
  const ent = soma(list.filter(t => t.tipo === "entrada"));
  const sai = soma(list.filter(t => t.tipo === "saida"));
  $("#hojeTiles").innerHTML = `
    <div class="tile"><span class="label">Entrou hoje</span><span class="v pos">${brl(ent)}</span></div>
    <div class="tile"><span class="label">Saiu hoje</span><span class="v neg">${brl(sai)}</span></div>
    <div class="tile big"><span class="label">Saldo de hoje</span><span class="v">${brlS(ent - sai)}</span></div>`;
  $("#hojeCount").textContent = list.length ? `${list.length} ${list.length === 1 ? "lançamento" : "lançamentos"}` : "";
  $("#hojeLista").innerHTML = !S.pronto.hoje ? carregando : listaPorDia(list, "Nada lançado hoje. Use os botões acima.");

  // Avisos para o dono: contas vencidas ou vencendo.
  let av = "";
  if (S.dono && S.pronto.contas) {
    const pend = pendenciasContas(ym(new Date()));
    const urg = pend.filter(p => p.s === "late" || p.s === "today" || p.s === "soon");
    if (urg.length) av = `<section class="panel"><div class="panel-h"><h2>Contas para pagar logo</h2><button class="btn ghost small" type="button" data-go2="contas">Ver contas</button></div><div class="items">${urg.slice(0, 5).map(p => `<div class="item" data-s="${p.s}"><div><div class="desc">${esc(p.nome)}</div><span class="st ${p.s}">${esc(p.txt)}</span></div><span class="num" style="font-weight:600">${brl(p.valor)}</span></div>`).join("")}</div></section>`;
  }
  if (S.dono && S.pronto.backup && (S.hoje.length || S.pronto.contas && S.contas.length)) {
    const ult = S.backupDoc && S.backupDoc.ultimo;
    const dias = ult ? Math.round((parseDay(today()) - parseDay(ult)) / 86400000) : null;
    if (dias == null || dias > 7) av += `<section class="panel"><div class="panel-h"><h2>Hora de fazer backup</h2><button class="btn ghost small" type="button" data-go2="ajustes">Fazer backup</button></div><p class="hint">${dias == null ? "Você ainda não baixou nenhum backup." : `O último backup foi há ${dias} dias.`} Leva um toque, em Ajustes.</p></section>`;
  }
  $("#alertasHoje").innerHTML = av;
}
$("#alertasHoje").addEventListener("click", e => { const b = e.target.closest("[data-go2]"); if (b) irPara(b.dataset.go2); });

/* ---------- Mês ---------- */
function dadosMes(mes) {
  const tx = S.tx.filter(t => t.data.startsWith(mes)).concat(S.sal.filter(s => s.data.startsWith(mes)).map(salComoTx));
  const ent = soma(tx.filter(t => t.tipo === "entrada"));
  const sai = soma(tx.filter(t => t.tipo === "saida"));
  return { tx, ent, sai, lucro: ent - sai };
}
function compara(atual, antes, maiorEhBom) {
  if (!antes) return "";
  const p = Math.round((atual - antes) / Math.abs(antes) * 100);
  if (!isFinite(p) || p === 0) return `igual ao mês passado`;
  const bom = (p > 0) === maiorEhBom;
  return `<span class="${bom ? "pos" : "neg"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}%</span> vs mês passado`;
}
function renderMes() {
  $("#monthname").textContent = nomeMes(S.mes);
  const pronto = S.pronto.tx && S.pronto.sal;
  const A = dadosMes(S.mes), B = dadosMes(addMonths(S.mes, -1));
  const aPagar = soma(pendenciasContas(S.mes).filter(p => p.s !== "paid"));
  const P = calcPerda(A.tx.filter(t => t.tipo === "entrada"));
  $("#mesTiles").innerHTML = `
    <div class="tile big"><span class="label">${A.lucro < 0 ? "Prejuízo do mês" : "Lucro do mês"}</span><span class="v">${brlS(A.lucro)}</span><span class="sub">descontando as taxas: ${brlS(A.lucro - P.perda)} · mês passado: ${brlS(B.lucro)}</span></div>
    <div class="tile"><span class="label">Entradas</span><span class="v pos">${brl(A.ent)}</span><span class="sub">${pronto ? compara(A.ent, B.ent, true) : ""}</span></div>
    <div class="tile"><span class="label">Saídas</span><span class="v neg">${brl(A.sai)}</span><span class="sub">${pronto ? compara(A.sai, B.sai, false) : ""}</span></div>
    <div class="tile"><span class="label">Perda com taxas</span><span class="v neg">${brl(P.perda)}</span><span class="sub">${fmtPct(P.pct)} do que entrou</span></div>
    <div class="tile"><span class="label">Falta pagar</span><span class="v">${brl(aPagar)}</span><span class="sub">fixos, salários e contas</span></div>`;

  if (!pronto) { ["#chartDias", "#porGrupo", "#porCat", "#porEntrada", "#perdaTaxas", "#mesLista"].forEach(s => ($(s).innerHTML = carregando)); return; }

  $("#chartDias").innerHTML = graficoDias(A.tx, S.mes);

  // tipo de gasto
  const saidas = A.tx.filter(t => t.tipo === "saida");
  const porG = Object.fromEntries(GRUPO_ORDEM.map(g => [g, soma(saidas.filter(t => (t.grupo || "variavel") === g))]));
  $("#porGrupo").innerHTML = A.sai ? `
    <div class="stack" role="img" aria-label="Divisão das saídas por tipo">${GRUPO_ORDEM.filter(g => porG[g]).map(g => `<span style="width:${porG[g] / A.sai * 100}%;background:var(--g-${g})" title="${esc(GRUPOS[g])}: ${brl(porG[g])}"></span>`).join("")}</div>
    <div class="bars">${GRUPO_ORDEM.map(g => `<div class="bar-h"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:8px;background:var(--g-${g})"></i>${esc(GRUPOS[g])}</span><span class="num">${brl(porG[g])} <span class="muted">· ${Math.round(porG[g] / A.sai * 100)}%</span></span></div>`).join("")}</div>
    ${porG.surpresa ? `<p class="hint">Imprevistos este mês: ${saidas.filter(t => t.grupo === "surpresa").length} lançamento(s). Vale olhar se algum pode virar prevenção.</p>` : ""}`
    : `<div class="empty">Nenhuma saída neste mês.</div>`;

  $("#porCat").innerHTML = barras(saidas, A.sai, "var(--neg)", "Nenhuma saída neste mês.");
  const entradas = A.tx.filter(t => t.tipo === "entrada");
  $("#porEntrada").innerHTML = barras(entradas, A.ent, "var(--pos)", "Nenhuma entrada neste mês.");
  $("#perdaTaxas").innerHTML = tabelaPerda(P);

  const filtrada = A.tx.filter(t => S.filtro === "todos" || t.tipo === S.filtro);
  $("#mesLista").innerHTML = listaPorDia(filtrada, "Nenhum movimento neste mês.");
}
function tabelaPerda(P) {
  const n = c => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!P.bruto) return `<div class="empty">Nenhuma entrada neste mês.</div>`;
  const rows = P.linhas.filter(l => l.bruto).map(l => `<tr><td>${esc(FORMAS[l.f])}</td><td class="num">${n(l.bruto)}</td><td class="num">${fmtPct(l.taxa)}</td><td class="num neg">${l.perda ? "−" + n(l.perda) : "—"}</td><td class="num">${n(l.liquido)}</td></tr>`).join("");
  return `<div class="scroll"><table class="tbl"><thead><tr><th>Forma</th><th>Recebido</th><th>Taxa</th><th>Perdeu</th><th>Sobra</th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${n(P.bruto)}</td><td class="num">${fmtPct(P.pct)}</td><td class="num neg">−${n(P.perda)}</td><td class="num">${n(P.bruto - P.perda)}</td></tr></tfoot></table></div>
    <p class="hint">Valores em R$. Como calcula: perda = valor recebido × taxa ÷ 100. A % total é a perda dividida por tudo que entrou. As taxas de cada forma o dono muda em Ajustes. Se você também lança a taxa da maquininha como saída, ela vai aparecer duas vezes.</p>`;
}
function barras(list, total, cor, vazio) {
  const por = {};
  list.forEach(t => (por[t.categoria || "Outros"] = (por[t.categoria || "Outros"] || 0) + t.valor));
  const rows = Object.entries(por).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<div class="empty">${vazio}</div>`;
  return rows.map(([c, v]) => {
    const pct = total ? Math.round(v / total * 100) : 0;
    return `<div class="bar-row"><div class="bar-h"><span>${esc(c)}</span><span class="num">${brl(v)} <span class="muted">· ${pct}%</span></span></div><div class="bar"><span style="width:${Math.max(v / rows[0][1] * 100, 2)}%;background:${cor}"></span></div></div>`;
  }).join("");
}
function graficoDias(tx, mes) {
  const n = diasNoMes(mes);
  const ent = Array(n).fill(0), sai = Array(n).fill(0);
  tx.forEach(t => { const d = Number(t.data.slice(8, 10)) - 1; (t.tipo === "entrada" ? ent : sai)[d] += t.valor; });
  const max = Math.max(...ent, ...sai);
  if (!max) return `<div class="empty">Sem movimentos neste mês.</div>`;
  const W = 340, H = 170, L = 34, T = 8, B = 20, pw = W - L - 4, ph = H - T - B;
  const step = pw / n, bw = Math.max(2, Math.min(7, step / 2 - 1.5));
  const y = v => T + ph - (v / max) * ph;
  const ticks = [0, max / 2, max];
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Entradas e saídas por dia do mês">`;
  ticks.forEach(v => { s += `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${esc(brlCurto(v))}</text>`; });
  for (let i = 0; i < n; i++) {
    const cx = L + step * i + step / 2;
    const tip = `Dia ${i + 1}: entrou ${brl(ent[i])}, saiu ${brl(sai[i])}`;
    s += `<g><title>${esc(tip)}</title><rect x="${cx - step / 2}" y="${T}" width="${step}" height="${ph}" fill="transparent"/>`;
    if (ent[i]) s += `<rect x="${cx - bw - 1}" y="${y(ent[i])}" width="${bw}" height="${T + ph - y(ent[i])}" rx="1.5" fill="var(--pos)"/>`;
    if (sai[i]) s += `<rect x="${cx + 1}" y="${y(sai[i])}" width="${bw}" height="${T + ph - y(sai[i])}" rx="1.5" fill="var(--neg)"/>`;
    s += `</g>`;
    if ((i + 1) === 1 || (i + 1) % 5 === 0) s += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${i + 1}</text>`;
  }
  s += `</svg>`;
  return s + `<div class="legend"><span><i style="background:var(--pos)"></i>Entradas</span><span><i style="background:var(--neg)"></i>Saídas</span><span class="muted">Toque e segure numa barra para ver o valor.</span></div>`;
}
$("#filtroMes").addEventListener("click", e => {
  const b = e.target.closest("[data-f]"); if (!b) return;
  S.filtro = b.dataset.f;
  $$("#filtroMes [data-f]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  renderMes();
});

/* ---------- Contas ---------- */
function statusVenc(venc, pago) {
  if (pago) return ["paid", "Paga"];
  const diff = Math.round((parseDay(venc) - parseDay(today())) / 86400000);
  if (diff < 0) return ["late", `Venceu há ${-diff} dia${diff < -1 ? "s" : ""}`];
  if (diff === 0) return ["today", "Vence hoje"];
  if (diff <= 5) return ["soon", `Vence em ${diff} dia${diff > 1 ? "s" : ""}`];
  return ["ok", "Vence " + parseDay(venc).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })];
}
const vencNoMes = (mes, dia) => mes + "-" + pad(Math.min(Math.max(1, dia || 1), diasNoMes(mes)));
function pagoFixo(f, mes) { return S.tx.filter(t => t.fixoId === f.id && t.data.startsWith(mes)); }
function pagoSal(p, mes) { return S.sal.filter(s => s.funcionarioId === p.id && s.data.startsWith(mes)); }
// Tudo que tem que ser pago no mês, com status.
function pendenciasContas(mes) {
  const out = [];
  S.fixos.forEach(f => {
    const pg = pagoFixo(f, mes);
    const [s, txt] = statusVenc(vencNoMes(mes, f.dia), pg.length > 0);
    out.push({ nome: f.descricao, valor: pg.length ? soma(pg) : f.valor, s, txt });
  });
  S.equipe.forEach(p => {
    const pago = soma(pagoSal(p, mes));
    const falta = Math.max(0, (p.salario || 0) - pago);
    const [s, txt] = statusVenc(vencNoMes(mes, p.dia), falta === 0);
    out.push({ nome: "Salário · " + p.nome, valor: falta === 0 ? pago : falta, s, txt });
  });
  S.contas.filter(c => (!c.pago && c.vencimento.slice(0, 7) <= mes) || (c.pago && (c.pagoEm || "").startsWith(mes)) || (!c.pago && c.vencimento.startsWith(mes))).forEach(c => {
    const [s, txt] = statusVenc(c.vencimento, c.pago);
    out.push({ nome: c.descricao, valor: c.valor, s, txt });
  });
  const ord = { late: 0, today: 1, soon: 2, ok: 3, paid: 4 };
  return out.sort((a, b) => ord[a.s] - ord[b.s]);
}
function inlinePagar(kind, id, valor, extra = "") {
  return `<form class="item-pay" data-paykind="${kind}" data-payid="${esc(id)}" style="grid-column:1/-1;gap:10px">
    ${extra}
    <div class="row2"><div class="field"><label>Valor pago (R$)</label><input name="valor" inputmode="decimal" value="${centsToInput(valor)}"></div>
    <div class="field"><label>Data</label><input name="data" type="date" value="${today()}"></div></div>
    <div class="chips" role="group" aria-label="Pago como">${FORMAS_SAI.map(k => `<button type="button" data-pfm="${k}" aria-pressed="${k === "pix"}">${FORMAS[k]}</button>`).join("")}</div>
    <div class="row"><button class="btn small" type="submit">Confirmar pagamento</button><button class="btn ghost small" type="button" data-cancel>Cancelar</button></div>
  </form>`;
}
function renderContas() {
  $("#cmonthname").textContent = nomeMes(S.mes);
  if (!S.pronto.fixos || !S.pronto.equipe || !S.pronto.contas || !S.pronto.tx || !S.pronto.sal) {
    ["#fixosLista", "#equipeLista", "#contasLista"].forEach(s => ($(s).innerHTML = carregando)); return;
  }
  const mes = S.mes;
  const pend = pendenciasContas(mes);
  const falta = soma(pend.filter(p => p.s !== "paid"));
  const atras = pend.filter(p => p.s === "late");
  $("#contasTiles").innerHTML = `
    <div class="tile big"><span class="label">Falta pagar em ${esc(nomeMes(mes).split(" ")[0])}</span><span class="v">${brl(falta)}</span></div>
    <div class="tile"><span class="label">Já pago</span><span class="v pos">${brl(soma(pend.filter(p => p.s === "paid")))}</span></div>
    <div class="tile"><span class="label">Atrasadas</span><span class="v ${atras.length ? "neg" : ""}">${atras.length}</span><span class="sub">${atras.length ? brl(soma(atras)) : "nenhuma"}</span></div>`;

  // fixos
  const fixos = [...S.fixos].sort((a, b) => (a.dia || 0) - (b.dia || 0));
  $("#fixosTotal").textContent = fixos.length ? "Total previsto " + brl(soma(fixos)) : "";
  $("#fixosLista").innerHTML = fixos.length ? fixos.map(f => {
    const pg = pagoFixo(f, mes);
    const [s, txt] = statusVenc(vencNoMes(mes, f.dia), pg.length > 0);
    const editando = S.inline && S.inline.id === "fixo:" + f.id;
    return `<div class="item" data-s="${s}"><div><div class="desc">${esc(f.descricao)}</div><span class="st ${s}">${esc(pg.length ? `Paga ${brl(soma(pg))} em ${parseDay(pg[0].data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : txt)}</span> <span class="chip">${esc(f.categoria)}</span></div><span class="num" style="font-weight:600">${brl(f.valor)}</span>
      ${editando ? inlinePagar("fixo", f.id, f.valor) : `<div class="acts">${pg.length ? "" : `<button type="button" class="pay" data-open="fixo:${esc(f.id)}">Marcar como paga</button>`}<button type="button" class="del" data-delfixo="${esc(f.id)}">Excluir</button></div>`}</div>`;
  }).join("") : `<div class="empty">Nenhum gasto fixo cadastrado.</div>`;

  // equipe
  const eq = [...S.equipe].sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  $("#salTotal").textContent = eq.length ? "Folha " + brl(soma(eq, p => p.salario)) : "";
  $("#equipeLista").innerHTML = eq.length ? eq.map(p => {
    const pgs = pagoSal(p, mes);
    const pago = soma(pgs);
    const falta = Math.max(0, (p.salario || 0) - pago);
    const [s, txt] = statusVenc(vencNoMes(mes, p.dia), falta === 0);
    const vales = pgs.filter(x => x.tipo === "vale");
    const editando = S.inline && S.inline.id === "sal:" + p.id;
    const info = falta === 0 ? `Pago ${brl(pago)}` : pago ? `Pago ${brl(pago)}, falta ${brl(falta)} · ${txt}` : txt;
    return `<div class="item" data-s="${s}"><div><div class="desc">${esc(p.nome)}</div><span class="st ${s}">${esc(info)}</span>${vales.length ? ` <span class="chip">${vales.length} vale${vales.length > 1 ? "s" : ""}</span>` : ""}</div><span class="num" style="font-weight:600">${brl(p.salario)}</span>
      ${editando ? inlinePagar("sal", p.id, S.inline.vale ? 0 : falta || p.salario, `<div class="seg" role="group" aria-label="Tipo de pagamento"><button type="button" data-stipo="salario" aria-pressed="${!S.inline.vale}">Salário</button><button type="button" data-stipo="vale" aria-pressed="${!!S.inline.vale}">Vale / adiantamento</button></div>`)
      : `<div class="acts"><button type="button" class="pay" data-open="sal:${esc(p.id)}">Pagar salário</button><button type="button" data-open="sal:${esc(p.id)}" data-vale="1">Dar vale</button><button type="button" class="del" data-delfunc="${esc(p.id)}">Excluir</button></div>`}</div>`;
  }).join("") : `<div class="empty">Nenhum funcionário cadastrado.</div>`;

  // contas avulsas
  const contas = S.contas.filter(c => !c.pago || (c.pagoEm || "").startsWith(mes))
    .sort((a, b) => (a.pago - b.pago) || String(a.vencimento).localeCompare(String(b.vencimento)));
  const abertas = S.contas.filter(c => !c.pago);
  $("#contasTotal").textContent = abertas.length ? brl(soma(abertas)) + " em aberto" : "";
  $("#contasLista").innerHTML = contas.length ? contas.map(c => {
    const [s, txt] = statusVenc(c.vencimento, c.pago);
    const editando = S.inline && S.inline.id === "conta:" + c.id;
    return `<div class="item" data-s="${s}"><div><div class="desc">${esc(c.descricao)}</div><span class="st ${s}">${esc(txt)}</span> <span class="chip">${esc(c.categoria || "Outros")}</span></div><span class="num" style="font-weight:600">${brl(c.valor)}</span>
      ${editando ? inlinePagar("conta", c.id, c.valor) : `<div class="acts">${c.pago ? "" : `<button type="button" class="pay" data-open="conta:${esc(c.id)}">Marcar como paga</button>`}<button type="button" class="del" data-delconta="${esc(c.id)}">Excluir</button></div>`}</div>`;
  }).join("") : `<div class="empty">Nenhuma conta avulsa em aberto.</div>`;

  fillCatSelect("#fx-cat", "fixo");
  fillCatSelect("#ct-cat", "variavel");
}
function fillCatSelect(sel, grupoPreferido) {
  const el = $(sel); const atual = el.value;
  const lista = [...cats().saida].sort((a, b) => (b.grupo === grupoPreferido) - (a.grupo === grupoPreferido));
  el.innerHTML = lista.map(c => `<option>${esc(c.nome)}</option>`).join("");
  if (atual && lista.some(c => c.nome === atual)) el.value = atual;
}

$("#t-contas").addEventListener("click", e => {
  const t = e.target;
  const open = t.closest("[data-open]");
  if (open) { S.inline = { id: open.dataset.open, vale: !!open.dataset.vale }; renderContas(); $(".item-pay input[name=valor]")?.focus(); return; }
  if (t.closest("[data-cancel]")) { S.inline = null; renderContas(); return; }
  const fm = t.closest("[data-pfm]");
  if (fm) { fm.parentElement.querySelectorAll("[data-pfm]").forEach(b => b.setAttribute("aria-pressed", String(b === fm))); return; }
  const st = t.closest("[data-stipo]");
  if (st) { S.inline.vale = st.dataset.stipo === "vale"; renderContas(); return; }
  const df = t.closest("[data-delfixo]");
  if (df) return confirmThen(df, "fx" + df.dataset.delfixo, () => be.del("fixos", df.dataset.delfixo).catch(writeErr));
  const dfu = t.closest("[data-delfunc]");
  if (dfu) return confirmThen(dfu, "fu" + dfu.dataset.delfunc, () => be.del("funcionarios", dfu.dataset.delfunc).catch(writeErr));
  const dc = t.closest("[data-delconta]");
  if (dc) return confirmThen(dc, "ct" + dc.dataset.delconta, () => be.del("contas", dc.dataset.delconta).catch(writeErr));
});
$("#t-contas").addEventListener("submit", e => {
  const f = e.target.closest(".item-pay"); if (!f) return;
  e.preventDefault();
  const valor = parseBRL(f.valor.value);
  const data = f.data.value || today();
  const forma = f.querySelector("[data-pfm][aria-pressed=true]")?.dataset.pfm || "pix";
  if (!valor) { toast("Informe o valor pago."); return; }
  const kind = f.dataset.paykind, id = f.dataset.payid;
  const base = { valor, data, forma, autor: S.user.email, criadoPor: S.user.uid, criadoEm: be.agora() };
  if (kind === "fixo") {
    const fx = S.fixos.find(x => x.id === id); if (!fx) return;
    be.add("lancamentos", { ...base, tipo: "saida", categoria: fx.categoria, grupo: "fixo", descricao: fx.descricao, fixoId: id }).catch(writeErr);
    toast("Gasto fixo pago e lançado");
  } else if (kind === "sal") {
    const p = S.equipe.find(x => x.id === id); if (!p) return;
    be.add("salarios", { ...base, funcionarioId: id, nome: p.nome, tipo: S.inline.vale ? "vale" : "salario" }).catch(writeErr);
    toast(S.inline.vale ? "Vale registrado" : "Salário pago e lançado");
  } else if (kind === "conta") {
    const c = S.contas.find(x => x.id === id); if (!c) return;
    be.update("contas", id, { pago: true, pagoEm: data }).catch(writeErr);
    be.add("lancamentos", { ...base, tipo: "saida", categoria: c.categoria || "Outros", grupo: grupoDaCat(c.categoria), descricao: c.descricao, contaId: id }).catch(writeErr);
    toast("Conta paga e lançada como saída");
  }
  S.inline = null;
  if (!data.startsWith(S.mes)) { S.mes = data.slice(0, 7); assinarMes(); }
  renderContas();
});
$("#fixoForm").addEventListener("submit", e => {
  e.preventDefault();
  const descricao = $("#fx-desc").value.trim().slice(0, 120), valor = parseBRL($("#fx-valor").value), dia = parseInt($("#fx-dia").value, 10);
  if (!descricao || !valor || !(dia >= 1 && dia <= 31)) { $("#fixoMsg").textContent = "Preencha nome, valor e o dia do vencimento (1 a 31)."; return; }
  $("#fixoMsg").textContent = "";
  be.add("fixos", { descricao, valor, dia, categoria: $("#fx-cat").value, criadoPor: S.user.uid, criadoEm: be.agora() }).catch(writeErr);
  e.target.reset(); toast("Gasto fixo cadastrado");
});
$("#funcForm").addEventListener("submit", e => {
  e.preventDefault();
  const nome = $("#fu-nome").value.trim().slice(0, 60), salario = parseBRL($("#fu-sal").value), dia = parseInt($("#fu-dia").value, 10);
  if (!nome || !salario || !(dia >= 1 && dia <= 31)) { $("#funcMsg").textContent = "Preencha nome, salário e o dia do pagamento (1 a 31)."; return; }
  $("#funcMsg").textContent = "";
  be.add("funcionarios", { nome, salario, dia, criadoPor: S.user.uid, criadoEm: be.agora() }).catch(writeErr);
  e.target.reset(); toast("Funcionário cadastrado");
});
$("#contaForm").addEventListener("submit", e => {
  e.preventDefault();
  const descricao = $("#ct-desc").value.trim().slice(0, 120), valor = parseBRL($("#ct-valor").value), vencimento = $("#ct-venc").value;
  if (!descricao || !valor || !vencimento) { $("#contaMsg").textContent = "Preencha fornecedor, valor e vencimento."; return; }
  $("#contaMsg").textContent = "";
  be.add("contas", { descricao, valor, vencimento, categoria: $("#ct-cat").value, pago: false, criadoPor: S.user.uid, criadoEm: be.agora() }).catch(writeErr);
  e.target.reset(); toast("Conta adicionada");
});

/* ---------- Fechar caixa ---------- */
const fcEl = { data: $("#fc-data"), troco: $("#fc-troco"), contado: $("#fc-contado"), retirado: $("#fc-retirado"), obs: $("#fc-obs") };
fcEl.data.value = today();
let fcCarregado = null;
function txDoDia(d) {
  if (d === today()) return S.hoje.filter(t => t.data === d);
  return S.tx.filter(t => t.data === d);
}
function renderCaixa() {
  const d = fcEl.data.value || today();
  const fechado = S.fechamentos.find(f => f.data === d);
  const anterior = S.fechamentos.filter(f => f.data < d).sort((a, b) => b.data.localeCompare(a.data))[0];
  // Quando muda o dia ou chega o fechamento salvo, preenche o formulário uma vez.
  const chave = d + "|" + (fechado ? fechado.data + fechado.contado : "novo") + "|" + (anterior ? anterior.data : "");
  if (fcCarregado !== chave) {
    fcCarregado = chave;
    if (fechado) {
      fcEl.troco.value = centsToInput(fechado.troco || 0);
      fcEl.contado.value = centsToInput(fechado.contado || 0);
      fcEl.retirado.value = fechado.retirado ? centsToInput(fechado.retirado) : "";
      fcEl.obs.value = fechado.obs || "";
    } else {
      fcEl.troco.value = anterior && anterior.ficou != null ? centsToInput(anterior.ficou) : "";
      fcEl.contado.value = ""; fcEl.retirado.value = ""; fcEl.obs.value = "";
    }
  }
  $("#fcTrocoHint").textContent = !fechado && anterior && anterior.ficou != null ? `Preenchido com o que ficou na gaveta no fechamento de ${diaLabel(anterior.data)}.` : "";

  const precisaMes = d !== today();
  const prontoTx = precisaMes ? (S.dono && S.pronto.tx && d.slice(0, 7) >= addMonths(S.mes, -1) && d.slice(0, 7) <= S.mes) : S.pronto.hoje;
  if (precisaMes && !S.dono) {
    $("#fcTiles").innerHTML = ""; $("#fcCalc").innerHTML = `<span class="muted">Funcionários fecham só o caixa de hoje.</span>`;
    $("#fcResult").innerHTML = ""; $("#fcBtn").disabled = true; renderFcLista(); return;
  }
  if (precisaMes && S.dono && !(d.slice(0, 7) >= addMonths(S.mes, -1) && d.slice(0, 7) <= S.mes)) { S.mes = d.slice(0, 7); assinarMes(); }
  $("#fcBtn").disabled = !prontoTx;
  const list = txDoDia(d);
  const ent = list.filter(t => t.tipo === "entrada"), sai = list.filter(t => t.tipo === "saida");
  const por = f => soma(ent.filter(t => (t.forma || "dinheiro") === f));
  const saiDin = soma(sai.filter(t => (t.forma || "dinheiro") === "dinheiro"));
  $("#fcTiles").innerHTML = `
    <div class="tile"><span class="label">Vendeu no dia</span><span class="v pos">${brl(soma(ent))}</span><span class="sub">${FORMAS_ENT.concat(["cartao"]).filter(f => f === "dinheiro" || por(f)).map(f => `${esc(FORMAS[f])} ${brl(por(f))}`).join(" · ")}</span></div>
    <div class="tile"><span class="label">Gastou no dia</span><span class="v neg">${brl(soma(sai))}</span><span class="sub">em dinheiro da gaveta: ${brl(saiDin)}</span></div>`;
  const troco = parseBRL(fcEl.troco.value, true) || 0;
  const esperado = troco + por("dinheiro") - saiDin;
  $("#fcCalc").innerHTML = `
    <div class="l"><span>Troco quando abriu</span><span class="num">${brl(troco)}</span></div>
    <div class="l"><span>+ Entrou em dinheiro</span><span class="num pos">${brl(por("dinheiro"))}</span></div>
    <div class="l"><span>− Saiu em dinheiro</span><span class="num neg">${brl(saiDin)}</span></div>
    <div class="l total"><span>Deveria ter na gaveta</span><span class="num">${brl(esperado)}</span></div>`;
  const contado = parseBRL(fcEl.contado.value, true);
  if (contado == null) $("#fcResult").innerHTML = "";
  else {
    const dif = contado - esperado;
    $("#fcResult").innerHTML = dif === 0 ? `<div class="result ok">✓ Caixa bateu certinho</div>`
      : dif < 0 ? `<div class="result falta">Está faltando ${brl(-dif)}</div>` : `<div class="result sobra">Está sobrando ${brl(dif)}</div>`;
  }
  const retirado = parseBRL(fcEl.retirado.value, true) || 0;
  $("#fcFica").textContent = contado != null ? `Fica na gaveta para amanhã: ${brl(Math.max(0, contado - retirado))}` : "";
  $("#fcBtn").textContent = fechado ? "Atualizar fechamento" : "Fechar o caixa";
  renderFcLista();
}
function renderFcLista() {
  const l = S.fechamentos.slice(0, S.dono ? 31 : 7);
  $("#fcLista").innerHTML = !S.pronto.fechamentos ? carregando : l.length ? l.map(f => {
    const s = f.diferenca === 0 ? "paid" : f.diferenca < 0 ? "late" : "soon";
    const txt = f.diferenca === 0 ? "Bateu" : f.diferenca < 0 ? `Faltou ${brl(-f.diferenca)}` : `Sobrou ${brl(f.diferenca)}`;
    return `<div class="item" data-s="${s}"><div><div class="desc">${esc(diaLabel(f.data))}</div><span class="st ${s}">${esc(txt)}</span> <span class="muted small">vendas ${brl(f.vendas || 0)} · por ${esc(quem(f.autor))}</span>${f.obs ? `<div class="small muted">${esc(f.obs)}</div>` : ""}</div><span class="num" style="font-weight:600">${brl(f.contado || 0)}</span></div>`;
  }).join("") : `<div class="empty">Nenhum caixa fechado ainda.</div>`;
}
fcEl.data.addEventListener("change", () => { fcEl.data.dataset.mexeu = "1"; renderCaixa(); });
["troco", "contado", "retirado"].forEach(k => fcEl[k].addEventListener("input", renderCaixa));
$("#fcForm").addEventListener("submit", e => {
  e.preventDefault();
  const d = fcEl.data.value || today();
  const contado = parseBRL(fcEl.contado.value, true);
  if (contado == null) { $("#fcMsg").textContent = "Conte o dinheiro da gaveta e digite o valor."; fcEl.contado.focus(); return; }
  $("#fcMsg").textContent = "";
  const list = txDoDia(d);
  const ent = list.filter(t => t.tipo === "entrada"), sai = list.filter(t => t.tipo === "saida");
  const entDin = soma(ent.filter(t => (t.forma || "dinheiro") === "dinheiro"));
  const saiDin = soma(sai.filter(t => (t.forma || "dinheiro") === "dinheiro"));
  const troco = parseBRL(fcEl.troco.value, true) || 0;
  const retirado = Math.min(parseBRL(fcEl.retirado.value, true) || 0, contado);
  const esperado = troco + entDin - saiDin;
  const ja = S.fechamentos.find(f => f.data === d);
  be.set("fechamentos", d, {
    data: d, troco, entradasDinheiro: entDin, saidasDinheiro: saiDin, esperado, contado, diferenca: contado - esperado,
    retirado, ficou: contado - retirado, vendas: soma(ent), gastos: soma(sai), obs: fcEl.obs.value.trim().slice(0, 300),
    autor: S.user.email, criadoPor: S.user.uid, criadoEm: be.agora(),
  }).catch(writeErr);
  fcCarregado = null;
  toast(ja ? "Fechamento atualizado" : "Caixa fechado");
});

/* ---------- Devedores (fiado) ---------- */
const saldoDev = d => soma(d.movs || [], m => (m.tipo === "pagamento" ? -m.valor : m.valor));
const ultimoPag = d => (d.movs || []).filter(m => m.tipo === "pagamento").sort((a, b) => b.data.localeCompare(a.data))[0];
const dataBR = iso => parseDay(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
function renderDevedores() {
  prepararLogoPdf();
  if (!S.pronto.devedores) { $("#devLista").innerHTML = carregando; return; }
  const busca = ($("#dv-busca").value || "").trim().toLowerCase();
  const lista = S.devedores.map(d => ({ ...d, saldo: saldoDev(d), ult: ultimoPag(d) }))
    .filter(d => !busca || String(d.nome).toLowerCase().includes(busca));
  const devendo = lista.filter(d => d.saldo > 0);
  const atrasados = devendo.filter(d => d.combinado && d.combinado < today());
  $("#devTiles").innerHTML = `
    <div class="tile big"><span class="label">Total a receber</span><span class="v">${brl(soma(devendo, d => d.saldo))}</span><span class="sub">${devendo.length} ${devendo.length === 1 ? "pessoa" : "pessoas"} devendo</span></div>
    <div class="tile"><span class="label">Atrasados</span><span class="v ${atrasados.length ? "neg" : ""}">${atrasados.length}</span><span class="sub">${atrasados.length ? brl(soma(atrasados, d => d.saldo)) : "nenhum"}</span></div>
    <div class="tile"><span class="label">Recebido no mês</span><span class="v pos">${brl(soma(S.devedores.flatMap(d => d.movs || []).filter(m => m.tipo === "pagamento" && m.data.startsWith(ym(new Date())))))}</span></div>`;
  const ord = d => d.saldo <= 0 ? 3 : (d.combinado && d.combinado < today()) ? 0 : d.combinado ? 1 : 2;
  lista.sort((a, b) => ord(a) - ord(b) || String(a.combinado || "9").localeCompare(String(b.combinado || "9")) || String(a.nome).localeCompare(String(b.nome)));
  $("#devLista").innerHTML = lista.length ? lista.map(d => {
    let s = "ok", txt = "Sem data combinada";
    if (d.saldo <= 0) { s = "paid"; txt = "Em dia"; }
    else if (d.combinado) {
      const diff = Math.round((parseDay(d.combinado) - parseDay(today())) / 86400000);
      s = diff < 0 ? "late" : diff === 0 ? "today" : diff <= 3 ? "soon" : "ok";
      txt = diff < 0 ? `Atrasado: era para ${dataBR(d.combinado)}` : diff === 0 ? "Combinou pagar hoje" : `Combinou pagar em ${dataBR(d.combinado)}`;
    }
    const ed = S.inline && S.inline.id === "dev:" + d.id ? S.inline : null;
    const hist = S.inline && S.inline.id === "hist:" + d.id;
    const movs = [...(d.movs || [])].sort((a, b) => b.data.localeCompare(a.data));
    return `<div class="item" data-s="${s}"><div><div class="desc">${esc(d.nome)}</div><span class="st ${s}">${esc(txt)}</span>${d.telefone ? ` <span class="muted small">${esc(d.telefone)}</span>` : ""}
      <div class="small muted">${d.ult ? `Último pagamento: ${brl(d.ult.valor)} em ${dataBR(d.ult.data)}` : "Ainda não pagou nada"}</div></div>
      <span class="num ${d.saldo > 0 ? "neg" : "pos"}" style="font-weight:700">${brl(Math.max(0, d.saldo))}${d.saldo < 0 ? `<div class="small">crédito ${brl(-d.saldo)}</div>` : ""}</span>
      ${ed ? formDev(d, ed) : `<div class="acts">${d.saldo > 0 ? `<button type="button" class="pay" data-dev="pagamento" data-id="${esc(d.id)}">Recebi pagamento</button>` : ""}<button type="button" data-dev="divida" data-id="${esc(d.id)}">+ Anotar fiado</button><button type="button" data-devhist="${esc(d.id)}">${hist ? "Fechar histórico" : "Histórico"}</button>${hist ? `<button type="button" class="pdf" data-devpdf="${esc(d.id)}" aria-expanded="${S.pdfMenu === d.id}">Exportar PDF</button>` : ""}${S.dono ? `<button type="button" class="del" data-devdel="${esc(d.id)}">Excluir</button>` : ""}</div>`}${hist && !ed && S.pdfMenu === d.id ? `<div class="pdfmenu" role="menu"><button type="button" role="menuitem" data-pdfacao="enviar" data-id="${esc(d.id)}">Enviar (WhatsApp…)</button><button type="button" role="menuitem" data-pdfacao="baixar" data-id="${esc(d.id)}">Baixar PDF</button></div>` : ""}
      ${hist ? `<div style="grid-column:1/-1" class="small">${movs.length ? movs.map(m => `<div class="row" style="justify-content:space-between;border-bottom:1px dashed var(--line);padding:4px 0"><span>${esc(dataBR(m.data))} · ${m.tipo === "pagamento" ? "Pagou" + (m.forma ? " (" + esc(FORMAS[m.forma] || m.forma) + ")" : "") : "Fiado"}${m.obs ? " · " + esc(m.obs) : ""}</span><span class="num ${m.tipo === "pagamento" ? "pos" : "neg"}">${m.tipo === "pagamento" ? "−" : "+"}${brl(m.valor)}</span></div>`).join("") : "Sem movimentos."}</div>` : ""}</div>`;
  }).join("") : `<div class="empty">${busca ? "Ninguém com esse nome." : "Ninguém devendo. Use o botão abaixo para anotar um fiado."}</div>`;
}
// Extrato em PDF de uma pessoa: no celular abre o "Compartilhar" (WhatsApp etc.); no computador, baixa o arquivo.
let logoPdf; // a logo é preparada antes, para o compartilhar abrir na hora do toque
const prepararLogoPdf = () => { if (logoPdf === undefined) { logoPdf = null; carregarLogoJpeg("logo.png").then(l => { logoPdf = l; }); } };
const podeCompartilharPdf = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] })); } catch { return false; } };
async function exportarFiadoPdf(id, acao = "baixar") {
  const d = S.devedores.find(x => x.id === id); if (!d) return;
  let blob;
  try { blob = gerarPdfFiado({ loja: "Temperos da Nona", nome: d.nome, telefone: d.telefone, combinado: d.combinado, movs: d.movs || [], logoJpeg: logoPdf }); }
  catch (err) { console.error(err); toast("Não consegui gerar o PDF"); return; }
  const limpo = String(d.nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cliente";
  const nome = `fiado-${limpo}-${today()}.pdf`;
  const arq = typeof File === "function" ? new File([blob], nome, { type: "application/pdf" }) : null;
  if (acao === "enviar" && arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
    try { await navigator.share({ files: [arq], title: "Extrato de fiado - " + d.nome }); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  baixar(blob, nome);
  toast("PDF salvo nos downloads");
}
function formDev(d, ed) {
  const pag = ed.tipo === "pagamento";
  return `<form class="dev-form" data-devid="${esc(d.id)}" data-devtipo="${ed.tipo}" style="grid-column:1/-1;gap:10px">
    <div class="row2"><div class="field"><label>${pag ? "Quanto pagou (R$)" : "Quanto ficou devendo (R$)"}</label><input name="valor" inputmode="decimal" value="${pag ? centsToInput(Math.max(0, saldoDev(d))) : ""}" placeholder="0,00"></div>
    <div class="field"><label>Data</label><input name="data" type="date" value="${today()}"></div></div>
    ${pag ? `<div class="chips" role="group" aria-label="Pagou como">${FORMAS_ENT.map(k => `<button type="button" data-pfm="${k}" aria-pressed="${k === "dinheiro"}">${FORMAS[k]}</button>`).join("")}</div>
      <p class="hint">O pagamento também entra no caixa como entrada (categoria "Fiado recebido").</p>`
    : `<div class="field"><label>Combinou pagar quando? (opcional)</label><input name="combinado" type="date" value="${esc(d.combinado || "")}"></div>`}
    <div class="field"><label>Observação (opcional)</label><input name="obs" maxlength="80" placeholder="${pag ? "Ex: pagou metade" : "Ex: 2 marmitas"}"></div>
    <div class="row"><button class="btn small" type="submit">${pag ? "Confirmar pagamento" : "Anotar"}</button><button class="btn ghost small" type="button" data-cancel>Cancelar</button></div>
  </form>`;
}
$("#dv-busca").addEventListener("input", renderDevedores);
$("#t-devedores").addEventListener("click", e => {
  const t = e.target;
  const a = t.closest("[data-dev]");
  if (a) { S.inline = { id: "dev:" + a.dataset.id, tipo: a.dataset.dev }; renderDevedores(); $(".dev-form input[name=valor]")?.focus(); return; }
  if (t.closest("[data-cancel]")) { S.inline = null; renderDevedores(); return; }
  const h = t.closest("[data-devhist]");
  if (h) { S.inline = S.inline && S.inline.id === "hist:" + h.dataset.devhist ? null : { id: "hist:" + h.dataset.devhist }; renderDevedores(); return; }
  const px = t.closest("[data-devpdf]");
  if (px) { // dá para compartilhar? mostra as opções Enviar / Baixar; se não, baixa direto
    if (podeCompartilharPdf()) { S.pdfMenu = S.pdfMenu === px.dataset.devpdf ? null : px.dataset.devpdf; renderDevedores(); }
    else exportarFiadoPdf(px.dataset.devpdf, "baixar");
    return;
  }
  const pa = t.closest("[data-pdfacao]");
  if (pa) { S.pdfMenu = null; renderDevedores(); exportarFiadoPdf(pa.dataset.id, pa.dataset.pdfacao); return; }
  const fm = t.closest("[data-pfm]");
  if (fm) { fm.parentElement.querySelectorAll("[data-pfm]").forEach(b => b.setAttribute("aria-pressed", String(b === fm))); return; }
  const dd = t.closest("[data-devdel]");
  if (dd) return confirmThen(dd, "dv" + dd.dataset.devdel, () => be.del("devedores", dd.dataset.devdel).catch(writeErr));
});
$("#t-devedores").addEventListener("submit", e => {
  const f = e.target.closest(".dev-form"); if (!f) return;
  e.preventDefault();
  const d = S.devedores.find(x => x.id === f.dataset.devid); if (!d) return;
  const valor = parseBRL(f.valor.value);
  if (!valor) { toast("Digite o valor."); f.valor.focus(); return; }
  const data = f.data.value || today();
  if (!S.dono && data !== today()) { toast("Funcionários anotam só com a data de hoje."); return; }
  const tipo = f.dataset.devtipo;
  const mov = { tipo, valor, data, obs: f.obs.value.trim().slice(0, 80), autor: S.user.email };
  const upd = {};
  if (tipo === "pagamento") {
    mov.forma = f.querySelector("[data-pfm][aria-pressed=true]")?.dataset.pfm || "dinheiro";
    be.add("lancamentos", { tipo: "entrada", valor, categoria: "Fiado recebido", forma: mov.forma, data, descricao: "Fiado · " + d.nome, devedorId: d.id, autor: S.user.email, criadoPor: S.user.uid, criadoEm: be.agora() }).catch(writeErr);
    if (saldoDev(d) - valor <= 0) upd.combinado = "";
  } else if (f.combinado.value) upd.combinado = f.combinado.value;
  be.update("devedores", d.id, { ...upd, movs: [...(d.movs || []), mov].slice(-300), atualizadoEm: be.agora() }).catch(writeErr);
  S.inline = null;
  toast(tipo === "pagamento" ? "Pagamento registrado e lançado no caixa" : "Fiado anotado");
  renderDevedores();
});
$("#devForm").addEventListener("submit", e => {
  e.preventDefault();
  const nome = $("#dv-nome").value.trim().slice(0, 60), valor = parseBRL($("#dv-valor").value);
  if (!nome) { $("#devMsg").textContent = "Digite o nome."; return; }
  if (S.devedores.some(d => String(d.nome).toLowerCase() === nome.toLowerCase())) { $("#devMsg").textContent = "Esse nome já está na lista. Use “Anotar fiado” nele."; return; }
  $("#devMsg").textContent = "";
  const movs = valor ? [{ tipo: "divida", valor, data: today(), obs: $("#dv-obs").value.trim().slice(0, 80), autor: S.user.email }] : [];
  be.add("devedores", { nome, telefone: $("#dv-tel").value.trim().slice(0, 30), combinado: $("#dv-comb").value || "", movs, criadoPor: S.user.uid, criadoEm: be.agora(), atualizadoEm: be.agora() }).catch(writeErr);
  e.target.reset(); e.target.closest("details").open = false; toast("Devedor adicionado");
});

/* ---------- Backup ---------- */
const COLECOES = ["lancamentos", "fechamentos", "config", "contas", "fixos", "funcionarios", "salarios", "devedores"];
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function lerBackup() {
  const out = {};
  for (const c of COLECOES) out[c] = await be.lerTudo(c);
  return out;
}
const reais = c => (typeof c === "number" ? Math.round(c) / 100 : "");
const dt = iso => (iso ? String(iso).split("-").reverse().join("/") : "");
function abasBackup(B) {
  const lanc = [...B.lancamentos].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const devs = B.devedores || [];
  const cfg = Object.fromEntries((B.config || []).map(d => [d.id, d]));
  return [
    { nome: "Lançamentos", linhas: [["Data", "Tipo", "Tipo de gasto", "Categoria", "Descrição", "Forma", "Valor (R$)", "Lançado por", "id"],
      ...lanc.map(t => [dt(t.data), t.tipo === "entrada" ? "Entrada" : "Saída", t.tipo === "saida" ? GRUPOS[t.grupo || "variavel"] : "", t.categoria, t.descricao || "", FORMAS[t.forma] || t.forma || "", (t.tipo === "entrada" ? 1 : -1) * reais(t.valor), quem(t.autor), t.id])] },
    { nome: "Salários e vales", linhas: [["Data", "Funcionário", "Tipo", "Forma", "Valor (R$)", "id"],
      ...[...B.salarios].sort((a, b) => String(a.data).localeCompare(String(b.data))).map(s => [dt(s.data), s.nome, s.tipo === "vale" ? "Vale" : "Salário", FORMAS[s.forma] || "", reais(s.valor), s.id])] },
    { nome: "Fechamentos de caixa", linhas: [["Data", "Troco inicial", "Entrou em dinheiro", "Saiu em dinheiro", "Deveria ter", "Contado", "Diferença", "Retirado", "Ficou na gaveta", "Vendas do dia", "Gastos do dia", "Observação", "Fechado por"],
      ...[...B.fechamentos].sort((a, b) => String(a.data).localeCompare(String(b.data))).map(f => [dt(f.data), reais(f.troco), reais(f.entradasDinheiro), reais(f.saidasDinheiro), reais(f.esperado), reais(f.contado), reais(f.diferenca), reais(f.retirado), reais(f.ficou), reais(f.vendas), reais(f.gastos), f.obs || "", quem(f.autor)])] },
    { nome: "Devedores", linhas: [["Nome", "Telefone", "Deve (R$)", "Combinou pagar em", "Último pagamento", "Valor do último pagamento", "id"],
      ...devs.map(d => { const u = ultimoPag(d); return [d.nome, d.telefone || "", reais(saldoDev(d)), dt(d.combinado), u ? dt(u.data) : "", u ? reais(u.valor) : "", d.id]; })] },
    { nome: "Fiado - movimentos", linhas: [["Nome", "Data", "Tipo", "Valor (R$)", "Forma", "Observação", "Anotado por"],
      ...devs.flatMap(d => (d.movs || []).map(m => [d.nome, dt(m.data), m.tipo === "pagamento" ? "Pagamento" : "Fiado", reais(m.valor), FORMAS[m.forma] || "", m.obs || "", quem(m.autor)]))] },
    { nome: "Contas a pagar", linhas: [["Descrição", "Categoria", "Valor (R$)", "Vencimento", "Paga", "Paga em", "id"],
      ...B.contas.map(c => [c.descricao, c.categoria || "", reais(c.valor), dt(c.vencimento), c.pago ? "Sim" : "Não", dt(c.pagoEm), c.id])] },
    { nome: "Gastos fixos", linhas: [["Nome", "Categoria", "Valor (R$)", "Vence dia", "id"], ...B.fixos.map(f => [f.descricao, f.categoria, reais(f.valor), f.dia, f.id])] },
    { nome: "Funcionários", linhas: [["Nome", "Salário (R$)", "Paga dia", "id"], ...B.funcionarios.map(f => [f.nome, reais(f.salario), f.dia, f.id])] },
    { nome: "Configurações", linhas: [["Item", "Valor"],
      ...((cfg.categorias && cfg.categorias.saida) || []).map(c => ["Categoria de saída", `${c.nome} (${GRUPOS[c.grupo] || c.grupo})`]),
      ...((cfg.categorias && cfg.categorias.entrada) || []).map(c => ["Categoria de entrada", c]),
      ...Object.entries((cfg.taxas && cfg.taxas.valores) || {}).map(([k, v]) => ["Taxa " + (FORMAS[k] || k), v + "%"]),
      ...((cfg.acesso && cfg.acesso.funcionarios) || []).map(e => ["Funcionário liberado", e])] },
  ];
}
async function fazerBackup(tipo, btn) {
  const orig = btn.textContent; btn.disabled = true; btn.textContent = "Preparando…";
  try {
    const B = await lerBackup();
    const nome = `backup-caixa-${today()}`;
    if (tipo === "xlsx") baixar(gerarXlsx(abasBackup(B)), nome + ".xlsx");
    else baixar(new Blob([JSON.stringify({ app: "caixa-restaurante", versao: 1, geradoEm: new Date().toISOString(), colecoes: be.paraJSON(B) })], { type: "application/json" }), nome + ".json");
    be.set("config", "backup", { ultimo: today(), por: S.user.email }).catch(() => {});
    const total = Object.values(B).reduce((a, x) => a + x.length, 0);
    toast(`Backup baixado (${total} registros)`);
  } catch (e) { writeErr(e); }
  finally { btn.disabled = false; btn.textContent = orig; }
}
$("#btnBkXlsx").addEventListener("click", e => fazerBackup("xlsx", e.currentTarget));
$("#btnBkJson").addEventListener("click", e => fazerBackup("json", e.currentTarget));
let restaurando = null;
$("#bkArquivo").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j || j.app !== "caixa-restaurante" || !j.colecoes) throw new Error("arquivo");
    const docs = [];
    for (const c of COLECOES) for (const d of j.colecoes[c] || []) { if (!d || !d.id) continue; const { id, ...data } = d; docs.push([c, String(id), data]); }
    restaurando = { docs, data: (j.geradoEm || "").slice(0, 10) };
    $("#bkInfo").textContent = `Arquivo de ${dt(restaurando.data)} com ${docs.length} registros. Os dados com o mesmo registro serão substituídos pelos do arquivo; o que foi lançado depois continua.`;
    $("#btnBkRestaurar").hidden = false;
  } catch { restaurando = null; $("#btnBkRestaurar").hidden = true; $("#bkInfo").textContent = "Esse arquivo não é um backup do caixa (use o arquivo .json baixado aqui)."; }
});
$("#btnBkRestaurar").addEventListener("click", e => {
  if (!restaurando) return;
  const btn = e.currentTarget;
  confirmThen(btn, "restaurar", async () => {
    btn.disabled = true; btn.textContent = "Restaurando…";
    try { await be.gravarLote(restaurando.docs.map(([c, id, d]) => [c, id, be.deJSON(d)])); toast(`Backup restaurado (${restaurando.docs.length} registros)`); restaurando = null; btn.hidden = true; $("#bkInfo").textContent = ""; }
    catch (err) { writeErr(err); }
    finally { btn.disabled = false; btn.textContent = "Restaurar este backup"; }
  }, "Tem certeza? Toque de novo para restaurar");
});

/* ---------- Ajustes ---------- */
function renderAjustes() {
  if (S.dono) {
    const emails = (S.acesso && S.acesso.funcionarios) || [];
    $("#pessoasLista").innerHTML = `<div class="catrow"><span><b>${esc(S.user.email)}</b> <span class="chip">dono</span></span><span></span><span></span></div>` +
      emails.map(em => `<div class="catrow"><span>${esc(em)} <span class="chip">funcionário</span></span><span></span><button class="x del" type="button" data-rmemail="${esc(em)}">Remover</button></div>`).join("");
    const c = cats();
    $("#catSaida").innerHTML = c.saida.map((x, i) => `<div class="catrow"><span>${esc(x.nome)}</span><select data-cgrupo="${i}" aria-label="Tipo de ${esc(x.nome)}">${["variavel", "fixo", "surpresa"].map(g => `<option value="${g}" ${x.grupo === g ? "selected" : ""}>${esc(GRUPOS[g])}</option>`).join("")}</select><button class="x del" type="button" data-rmcs="${i}">Remover</button></div>`).join("");
    if (!document.activeElement || !document.activeElement.dataset.taxa) renderTaxas();
    const ub = S.backupDoc && S.backupDoc.ultimo;
    $("#bkUltimo").textContent = ub ? `Último backup: ${dt(ub)}${S.backupDoc.por ? " por " + quem(S.backupDoc.por) : ""}.` : "Nenhum backup feito ainda.";
    $("#catEntrada").innerHTML = c.entrada.map((x, i) => `<div class="catrow"><span>${esc(x)}</span><span></span><button class="x del" type="button" data-rmce="${i}">Remover</button></div>`).join("");
  }
}
function renderTaxas() {
  const tx = taxas();
  $("#taxasLista").innerHTML = FORMAS_ENT.map(f => `<div class="catrow"><label for="tx-${f}">${esc(FORMAS[f])}</label><span class="row" style="gap:6px;flex-wrap:nowrap"><input id="tx-${f}" data-taxa="${f}" inputmode="decimal" autocomplete="off" value="${String(tx[f] || 0).replace(".", ",")}" style="width:90px;text-align:right" ${f === "dinheiro" ? "disabled" : ""}><span>%</span></span><span></span></div>`).join("");
}
$("#taxasForm").addEventListener("submit", e => {
  e.preventDefault();
  const valores = {};
  for (const el of $$("[data-taxa]")) {
    const v = Number(String(el.value || "0").replace(",", ".").replace("%", "").trim());
    if (!isFinite(v) || v < 0 || v > 50) { toast(`Taxa de ${FORMAS[el.dataset.taxa]} inválida (use de 0 a 50).`); el.focus(); return; }
    valores[el.dataset.taxa] = Math.round(v * 100) / 100;
  }
  valores.dinheiro = 0;
  be.set("config", "taxas", { valores }).catch(writeErr);
  toast("Taxas salvas");
});
function salvarCats(novo) { be.set("config", "categorias", novo).catch(writeErr); }
$("#catSaida").addEventListener("change", e => {
  const s = e.target.closest("[data-cgrupo]"); if (!s) return;
  const c = cats(); const saida = c.saida.map(x => ({ ...x }));
  saida[+s.dataset.cgrupo].grupo = s.value;
  salvarCats({ saida, entrada: [...c.entrada] }); toast("Categoria atualizada");
});
$("#catSaida").addEventListener("click", e => {
  const b = e.target.closest("[data-rmcs]"); if (!b) return;
  confirmThen(b, "cs" + b.dataset.rmcs, () => {
    const c = cats(); const saida = c.saida.filter((_, i) => i !== +b.dataset.rmcs);
    if (!saida.length) { toast("Deixe pelo menos uma categoria."); return; }
    salvarCats({ saida, entrada: [...c.entrada] });
  }, "Remover?");
});
$("#catEntrada").addEventListener("click", e => {
  const b = e.target.closest("[data-rmce]"); if (!b) return;
  confirmThen(b, "ce" + b.dataset.rmce, () => {
    const c = cats(); const entrada = c.entrada.filter((_, i) => i !== +b.dataset.rmce);
    if (!entrada.length) { toast("Deixe pelo menos uma categoria."); return; }
    salvarCats({ saida: c.saida.map(x => ({ ...x })), entrada });
  }, "Remover?");
});
$("#catSaidaForm").addEventListener("submit", e => {
  e.preventDefault();
  const nome = $("#cs-nome").value.trim().slice(0, 40); if (!nome) return;
  const c = cats();
  if (c.saida.some(x => x.nome.toLowerCase() === nome.toLowerCase())) { toast("Essa categoria já existe."); return; }
  salvarCats({ saida: [...c.saida.map(x => ({ ...x })), { nome, grupo: "variavel" }], entrada: [...c.entrada] });
  $("#cs-nome").value = ""; toast("Categoria adicionada");
});
$("#catEntradaForm").addEventListener("submit", e => {
  e.preventDefault();
  const nome = $("#ce-nome").value.trim().slice(0, 40); if (!nome) return;
  const c = cats();
  if (c.entrada.some(x => x.toLowerCase() === nome.toLowerCase())) { toast("Essa categoria já existe."); return; }
  salvarCats({ saida: c.saida.map(x => ({ ...x })), entrada: [...c.entrada, nome] });
  $("#ce-nome").value = ""; toast("Categoria adicionada");
});
$("#pessoaForm").addEventListener("submit", e => {
  e.preventDefault();
  const email = $("#pe-email").value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $("#pessoaMsg").textContent = "Digite um e-mail válido."; return; }
  const lista = (S.acesso && S.acesso.funcionarios) || [];
  if (lista.includes(email) || email === S.user.email) { $("#pessoaMsg").textContent = "Esse e-mail já está liberado."; return; }
  if (!S.pronto.acesso && be.modo !== "demo") { $("#pessoaMsg").textContent = "Aguarde a conexão e tente de novo."; return; }
  $("#pessoaMsg").textContent = "";
  be.set("config", "acesso", { funcionarios: [...lista, email] }).catch(writeErr);
  $("#pe-email").value = ""; toast("Acesso liberado para " + email);
});
$("#pessoasLista").addEventListener("click", e => {
  const b = e.target.closest("[data-rmemail]"); if (!b) return;
  confirmThen(b, "pe" + b.dataset.rmemail, () => {
    const lista = ((S.acesso && S.acesso.funcionarios) || []).filter(x => x !== b.dataset.rmemail);
    be.set("config", "acesso", { funcionarios: lista }).catch(writeErr);
  }, "Remover?");
});
$("#btnOut").addEventListener("click", () => be.sair());

/* ================= janela de lançamento ================= */
const dlg = $("#dlg");
const F = { tipo: "saida", cat: null, grupo: "variavel", forma: "dinheiro", editId: null, editDoc: null };
function abrirForm(tipo, doc = null) {
  F.tipo = tipo; F.editId = doc ? doc.id : null; F.editDoc = doc;
  F.cat = doc ? doc.categoria : null;
  F.grupo = doc ? (doc.grupo || "variavel") : "variavel";
  F.forma = doc ? (doc.forma || "dinheiro") : "dinheiro";
  $("#sheet").className = "sheet " + tipo;
  $("#dlgTitle").textContent = doc ? "Corrigir lançamento" : tipo === "entrada" ? "Entrou dinheiro" : "Saiu dinheiro";
  $("#lblCat").textContent = tipo === "entrada" ? "De onde veio?" : "Com o quê?";
  $("#lblForma").textContent = tipo === "entrada" ? "Recebido como?" : "Pago como?";
  $("#f-desc").placeholder = tipo === "entrada" ? "Ex: almoço de sexta" : "Ex: 3 fardos de refrigerante";
  $("#grupoField").hidden = tipo !== "saida";
  $("#f-valor").value = doc ? centsToInput(doc.valor) : "";
  $("#f-desc").value = doc ? doc.descricao || "" : "";
  $("#f-data").value = doc ? doc.data : today();
  $("#f-data").max = "";
  $("#txDel").hidden = !doc;
  $("#txDel").classList.remove("confirm"); $("#txDel").textContent = "Excluir lançamento";
  $("#txSave").textContent = doc ? "Salvar correção" : "Salvar";
  $("#txMsg").textContent = "";
  desenharForm();
  dlg.showModal();
  setTimeout(() => $("#f-valor").focus(), 50);
}
function desenharForm() {
  const lista = F.tipo === "entrada" ? cats().entrada : cats().saida.map(c => c.nome);
  if (F.cat && !lista.includes(F.cat)) lista.push(F.cat);
  $("#f-cats").innerHTML = lista.map(n => `<button type="button" data-cat="${esc(n)}" aria-pressed="${n === F.cat}">${esc(n)}</button>`).join("");
  $$("#f-grupo [data-g]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.g === F.grupo)));
  const formas = F.tipo === "entrada" ? FORMAS_ENT : FORMAS_SAI;
  const lf = formas.includes(F.forma) ? formas : formas.concat([F.forma]);
  $("#f-forma").innerHTML = lf.map(k => `<button type="button" data-fm="${k}" aria-pressed="${k === F.forma}">${esc(FORMAS[k] || k)}</button>`).join("");
  const dicas = { variavel: "Compras do dia a dia, que mudam conforme o movimento.", fixo: "Conta que se repete todo mês (aluguel, luz…).", surpresa: "Gasto que não estava previsto: conserto, multa, equipamento quebrado…" };
  $("#grupoHint").textContent = dicas[F.grupo] || "";
}
$$("[data-novo]").forEach(b => b.addEventListener("click", () => abrirForm(b.dataset.novo)));
$("#dlgClose").addEventListener("click", () => dlg.close());
dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
$("#f-cats").addEventListener("click", e => {
  const b = e.target.closest("[data-cat]"); if (!b) return;
  F.cat = b.dataset.cat;
  if (F.tipo === "saida") F.grupo = grupoDaCat(F.cat);
  $("#txMsg").textContent = "";
  desenharForm();
});
$("#f-grupo").addEventListener("click", e => { const b = e.target.closest("[data-g]"); if (!b) return; F.grupo = b.dataset.g; desenharForm(); });
$("#f-forma").addEventListener("click", e => { const b = e.target.closest("[data-fm]"); if (!b) return; F.forma = b.dataset.fm; desenharForm(); });
$("#txForm").addEventListener("submit", e => {
  e.preventDefault();
  const msg = $("#txMsg");
  const valor = parseBRL($("#f-valor").value);
  if (!valor) { msg.textContent = "Digite o valor, por exemplo 85,90."; $("#f-valor").focus(); return; }
  if (!F.cat) { msg.textContent = F.tipo === "entrada" ? "Escolha de onde veio o dinheiro." : "Escolha com o que foi o gasto."; return; }
  const data = $("#f-data").value || today();
  if (!S.dono && data !== today()) { msg.textContent = "Funcionários lançam só com a data de hoje. Peça ao dono para lançar outros dias."; return; }
  const doc = {
    tipo: F.tipo, valor, categoria: F.cat, forma: F.forma, data,
    descricao: $("#f-desc").value.trim().slice(0, 120),
  };
  if (F.tipo === "saida") doc.grupo = F.grupo;
  if (F.editId) {
    const old = F.editDoc;
    const full = { ...doc, autor: old.autor || S.user.email, criadoPor: old.criadoPor, criadoEm: old.criadoEm, editadoPor: S.user.email };
    if (old.fixoId) full.fixoId = old.fixoId;
    if (old.contaId) full.contaId = old.contaId;
    if (old.devedorId) full.devedorId = old.devedorId;
    if (F.tipo !== "saida") delete full.grupo;
    be.set("lancamentos", F.editId, full).catch(writeErr);
    toast("Lançamento corrigido");
  } else {
    be.add("lancamentos", { ...doc, autor: S.user.email, criadoPor: S.user.uid, criadoEm: be.agora() }).catch(writeErr);
    toast(F.tipo === "entrada" ? "Entrada salva" : "Saída salva");
  }
  dlg.close();
});
$("#txDel").addEventListener("click", e => {
  const id = F.editId, old = F.editDoc; if (!id) return;
  confirmThen(e.currentTarget, "del" + id, () => {
    be.del("lancamentos", id).catch(writeErr);
    if (old.contaId && S.dono) be.update("contas", old.contaId, { pago: false, pagoEm: "" }).catch(() => {});
    if (old.devedorId) {
      const d = S.devedores.find(x => x.id === old.devedorId);
      if (d) { const movs = [...(d.movs || [])]; const i = movs.findIndex(m => m.tipo === "pagamento" && m.valor === old.valor && m.data === old.data); if (i >= 0) { movs.splice(i, 1); be.update("devedores", d.id, { movs }).catch(() => {}); } }
    }
    toast("Lançamento excluído");
    dlg.close();
  }, "Toque de novo para excluir");
});
// Abrir um lançamento da lista
let pendSal = null;
document.addEventListener("click", e => {
  const b = e.target.closest("[data-tx]"); if (!b) return;
  const id = b.dataset.tx;
  if (id.startsWith("sal:")) {
    const s = S.sal.find(x => "sal:" + x.id === id); if (!s) return;
    if (pendSal === id) { pendSal = null; be.del("salarios", s.id).catch(writeErr); toast("Pagamento de salário excluído"); return; }
    pendSal = id; setTimeout(() => { if (pendSal === id) pendSal = null; }, 3500);
    toast("Pagamentos de salário se corrigem excluindo. Toque de novo para excluir.");
    return;
  }
  const t = S.hoje.find(x => x.id === id) || S.tx.find(x => x.id === id);
  if (!t) return;
  if (!S.dono && t.criadoPor !== S.user.uid) { toast("Só o dono pode mudar lançamentos de outra pessoa."); return; }
  if (!S.dono && t.data !== today()) { toast("Funcionários só corrigem lançamentos de hoje."); return; }
  abrirForm(t.tipo, t);
});

/* ================= planilha (CSV) ================= */
$("#btnCsv").addEventListener("click", () => {
  const A = dadosMes(S.mes);
  const linhas = [["Data", "Tipo", "Tipo de gasto", "Categoria", "Descrição", "Forma", "Valor", "Lançado por"]];
  [...A.tx].sort((a, b) => a.data.localeCompare(b.data)).forEach(t => linhas.push([
    t.data.split("-").reverse().join("/"), t.tipo === "entrada" ? "Entrada" : "Saída", t.tipo === "saida" ? GRUPOS[t.grupo || "variavel"] : "",
    t.categoria, t.descricao || "", FORMAS[t.forma] || "", ((t.tipo === "entrada" ? 1 : -1) * t.valor / 100).toFixed(2).replace(".", ","), quem(t.autor),
  ]));
  linhas.push([], ["", "", "", "", "Total de entradas", "", (A.ent / 100).toFixed(2).replace(".", ",")], ["", "", "", "", "Total de saídas", "", (-A.sai / 100).toFixed(2).replace(".", ",")], ["", "", "", "", "Resultado", "", (A.lucro / 100).toFixed(2).replace(".", ",")]);
  const csv = "﻿" + linhas.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = `caixa-${S.mes}.csv`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
});

/* ================= entrar / criar conta ================= */
let modoCriar = false;
function setModo(criar) {
  modoCriar = criar;
  $("#authTitle").textContent = criar ? "Criar conta" : "Entrar";
  $("#authBtn").textContent = criar ? "Criar conta" : "Entrar";
  $("#authSwitch").textContent = criar ? "Já tenho conta. Entrar" : "Primeira vez? Criar conta";
  $("#a-senha").autocomplete = criar ? "new-password" : "current-password";
  $("#authMsg").textContent = "";
}
$("#authSwitch").addEventListener("click", () => setModo(!modoCriar));
$("#btnGoogle").addEventListener("click", async () => {
  const msg = $("#authMsg"); msg.className = "msg err"; msg.textContent = "";
  $("#btnGoogle").disabled = true;
  try { await be.entrarGoogle(); } catch (e) { msg.textContent = authError(e); }
  finally { $("#btnGoogle").disabled = false; }
});
be.resultadoRedirect().catch(e => { $("#authMsg").className = "msg err"; $("#authMsg").textContent = authError(e); });
$("#authForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const email = $("#a-email").value.trim(), senha = $("#a-senha").value;
  const msg = $("#authMsg"); msg.className = "msg err";
  if (!email || senha.length < 8) { msg.textContent = "Informe o e-mail e uma senha de pelo menos 8 caracteres."; return; }
  $("#authBtn").disabled = true; msg.textContent = "";
  try { modoCriar ? await be.criarConta(email, senha) : await be.entrar(email, senha); }
  catch (e) { msg.textContent = authError(e); }
  finally { $("#authBtn").disabled = false; }
});
$("#authReset").addEventListener("click", async () => {
  const email = $("#a-email").value.trim(); const msg = $("#authMsg");
  if (!email) { msg.className = "msg err"; msg.textContent = "Digite seu e-mail acima e toque de novo em Esqueci minha senha."; return; }
  try { await be.resetSenha(email); msg.className = "msg"; msg.textContent = "Se existir conta com esse e-mail, enviamos um link para criar nova senha."; }
  catch (e) { msg.className = "msg err"; msg.textContent = authError(e); }
});
$("#vDone").addEventListener("click", async () => {
  const u = await be.recarregar();
  if (u && u.emailVerified) entrar(u);
  else $("#vMsg").textContent = "Ainda não aparece como confirmado. Toque no link do e-mail e tente de novo.";
});
$("#vResend").addEventListener("click", async () => {
  try { await be.reenviar(); $("#vMsg").textContent = "E-mail reenviado."; } catch (e) { $("#vMsg").textContent = authError(e); }
});
$("#vOut").addEventListener("click", () => be.sair());

/* ================= instalação (PWA) ================= */
let promptInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; $("#btnInstall").hidden = false; });
$("#btnInstall").addEventListener("click", async () => {
  if (!promptInstalar) return;
  promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $("#btnInstall").hidden = true;
});
if ("serviceWorker" in navigator && location.protocol === "https:" && !window.__semSW) navigator.serviceWorker.register("sw.js").catch(() => {});
