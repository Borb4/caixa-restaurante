// Gera o extrato de fiado de UMA pessoa em PDF, sem bibliotecas (texto de verdade, leve, abre em qualquer celular).
// Uso: gerarPdfFiado({ loja, nome, telefone, combinado, movs, logoJpeg }) -> Blob

// Larguras das fontes padrão do PDF (Helvetica e Helvetica-Bold), caracteres 32..255 em WinAnsi. Servem para alinhar à direita.
const W_REG = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500".split(",").map(Number);
const W_BOLD = "278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556".split(",").map(Number);

// Texto -> códigos WinAnsi (acentos do português funcionam).
const ESPECIAIS = { "\u2212": 45, "\u2013": 150, "\u2014": 151, "\u2018": 145, "\u2019": 146, "\u201C": 147, "\u201D": 148, "\u2022": 149, "\u2026": 133, "\u20AC": 128, "\u202F": 32 };
function codigos(s) {
  const out = [];
  for (const ch of String(s ?? "").normalize("NFC")) {
    const c = ch.codePointAt(0);
    if (ESPECIAIS[ch] != null) out.push(ESPECIAIS[ch]);
    else if (c === 9 || c === 10 || c === 13) out.push(32);
    else if ((c >= 32 && c < 127) || (c >= 160 && c <= 255)) out.push(c);
    else out.push(63); // "?" para o que a fonte não tem (ex.: emoji)
  }
  return out;
}
const largura = (s, tam, bold) => codigos(s).reduce((a, c) => a + (bold ? W_BOLD : W_REG)[c - 32], 0) * tam / 1000;
const strPdf = cods => "(" + cods.map(c => c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : String.fromCharCode(c)).join("") + ")";
function cortar(s, tam, bold, max) { // encurta com "…" para caber
  if (largura(s, tam, bold) <= max) return s;
  let t = String(s);
  while (t.length > 1 && largura(t + "…", tam, bold) > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

// Cores do app (claro, caramelo).
const hex = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
const COR = { tinta: hex("#2F2924"), muted: hex("#8A7D70"), linha: hex("#D5C4A4"), rule: hex("#A8865A"), caramelo: hex("#8C6A3F"),
  bege: hex("#F4EFE7"), neg: hex("#A84A31"), pos: hex("#56703A"), branco: "1 1 1" };

const pad = n => String(n).padStart(2, "0");
const brl = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = iso => { const [y, m, d] = String(iso).split("-"); return d && m && y ? `${d}/${m}/${y}` : String(iso || ""); };
const FORMAS = { dinheiro: "Dinheiro", pix: "Pix", debito: "Débito", credito: "Crédito", vr: "Vale-refeição", cartao: "Cartão" };

export function gerarPdfFiado({ loja, nome, telefone, combinado, movs, logoJpeg, agora = new Date() }) {
  const PW = 595.28, PH = 841.89, M = 42; // A4
  const paginas = [];
  let ops, y;
  const novaPagina = () => { ops = []; paginas.push(ops); y = PH - M; };
  const txt = (s, x, yy, tam, { bold = false, cor = COR.tinta, fonte } = {}) =>
    ops.push(`BT /${fonte || (bold ? "F2" : "F1")} ${tam} Tf ${cor} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${strPdf(codigos(s))} Tj ET`);
  const txtDir = (s, xDir, yy, tam, o = {}) => txt(s, xDir - largura(s, tam, o.bold), yy, tam, o);
  const linha = (x1, y1, x2, y2, cor = COR.linha, esp = 0.8, tracejada = false) =>
    ops.push(`${cor} RG ${esp} w ${tracejada ? "[2 2] 0 d" : "[] 0 d"} ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  const retang = (x, yy, w, h, cor) => ops.push(`${cor} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);

  // Movimentos em ordem de data (mais antigo primeiro), com saldo acumulado.
  const lista = [...(movs || [])].map((m, i) => ({ ...m, i })).sort((a, b) => String(a.data).localeCompare(String(b.data)) || a.i - b.i);
  let saldo = 0, totFiado = 0, totPago = 0;
  const linhas = lista.map(m => {
    const pag = m.tipo === "pagamento";
    saldo += pag ? -m.valor : m.valor;
    if (pag) totPago += m.valor; else totFiado += m.valor;
    const desc = (pag ? "Pagamento" + (m.forma ? " (" + (FORMAS[m.forma] || m.forma) + ")" : "") : "Fiado") + (m.obs ? " · " + m.obs : "");
    return { data: dataBR(m.data), desc, fiado: pag ? "" : brl(m.valor), pago: pag ? brl(m.valor) : "", saldo };
  });

  // ---- Cabeçalho (só na 1ª página) ----
  novaPagina();
  const L = 60; // tamanho da logo
  if (logoJpeg) ops.push(`q ${L} 0 0 ${L} ${M} ${(y - L).toFixed(2)} cm /Logo Do Q`);
  const xT = logoJpeg ? M + L + 14 : M;
  txt(loja || "", xT, y - 22, 20, { fonte: "F3" });
  txt("Extrato de fiado", xT, y - 42, 11, { cor: COR.caramelo });
  txtDir("Emitido em " + `${pad(agora.getDate())}/${pad(agora.getMonth() + 1)}/${agora.getFullYear()}`, PW - M, y - 22, 9, { cor: COR.muted });
  txtDir(`às ${pad(agora.getHours())}:${pad(agora.getMinutes())}`, PW - M, y - 34, 9, { cor: COR.muted });
  y -= L + 14;
  linha(M, y, PW - M, y, COR.rule, 1.2);
  y -= 30;

  // Cliente + saldo
  txt("Cliente", M, y + 4, 9, { cor: COR.muted });
  txt(cortar(nome, 18, true, 300), M, y - 16, 18, { bold: true });
  let yInfo = y - 34;
  if (telefone) { txt("Telefone: " + telefone, M, yInfo, 10, { cor: COR.muted }); yInfo -= 14; }
  if (combinado && saldo > 0) { txt("Combinou pagar em " + dataBR(combinado), M, yInfo, 10, { cor: COR.muted }); yInfo -= 14; }
  const bw = 190, bh = 62, bx = PW - M - bw, by = y - 44;
  retang(bx, by, bw, bh, COR.bege);
  linha(bx, by, bx, by + bh, COR.rule, 2);
  txt(saldo > 0 ? "Total em aberto" : saldo < 0 ? "Crédito a favor do cliente" : "Situação", bx + 14, by + bh - 18, 9, { cor: COR.muted });
  const vSaldo = saldo === 0 ? "Tudo pago" : brl(Math.abs(saldo));
  txt(vSaldo, bx + 14, by + 16, 22, { bold: true, cor: saldo > 0 ? COR.neg : COR.pos });
  y = Math.min(yInfo, by) - 28;

  // ---- Tabela ----
  const col = { data: M + 8, desc: M + 70, fiado: PW - M - 190, pago: PW - M - 100, saldo: PW - M - 8 }; // fiado/pago/saldo = borda direita
  const cab = () => {
    retang(M, y - 8, PW - 2 * M, 24, COR.bege);
    txt("Data", col.data, y, 9, { bold: true, cor: COR.caramelo });
    txt("Descrição", col.desc, y, 9, { bold: true, cor: COR.caramelo });
    txtDir("Fiado", col.fiado, y, 9, { bold: true, cor: COR.caramelo });
    txtDir("Pago", col.pago, y, 9, { bold: true, cor: COR.caramelo });
    txtDir("Saldo", col.saldo, y, 9, { bold: true, cor: COR.caramelo });
    y -= 26;
  };
  cab();
  const RH = 22, RODAPE = M + 30;
  if (!linhas.length) { txt("Nenhum movimento anotado.", col.desc, y, 10, { cor: COR.muted }); y -= RH; }
  for (const r of linhas) {
    if (y < RODAPE + RH) { novaPagina(); cab(); }
    txt(r.data, col.data, y, 10);
    txt(cortar(r.desc, 10, false, col.fiado - 70 - col.desc), col.desc, y, 10);
    if (r.fiado) txtDir(r.fiado, col.fiado, y, 10, { cor: COR.neg });
    if (r.pago) txtDir(r.pago, col.pago, y, 10, { cor: COR.pos });
    txtDir(brl(r.saldo), col.saldo, y, 10, { bold: true });
    linha(M, y - 8, PW - M, y - 8, COR.linha, 0.6, true);
    y -= RH;
  }
  // Totais
  if (y < RODAPE + 60) novaPagina();
  y -= 4;
  linha(M, y + 6, PW - M, y + 6, COR.rule, 1.2);
  y -= 12;
  txt("Totais", col.desc, y, 10, { bold: true });
  txtDir(brl(totFiado), col.fiado, y, 10, { bold: true, cor: COR.neg });
  txtDir(brl(totPago), col.pago, y, 10, { bold: true, cor: COR.pos });
  txtDir(brl(saldo), col.saldo, y, 10, { bold: true });
  y -= 30;
  if (saldo > 0) txt(`Saldo em aberto: ${brl(saldo)}. Obrigado pela preferência!`, M, y, 11, { cor: COR.tinta });
  else txt("Obrigado pela preferência!", M, y, 11, { cor: COR.tinta });

  // Rodapé com número da página
  paginas.forEach((p, i) => {
    ops = p;
    linha(M, M + 10, PW - M, M + 10, COR.linha, 0.6);
    txt(`${loja || ""} · extrato de ${nome}`, M, M - 4, 8, { cor: COR.muted });
    txtDir(`Página ${i + 1} de ${paginas.length}`, PW - M, M - 4, 8, { cor: COR.muted });
  });

  return montarPdf(paginas.map(p => p.join("\n")), PW, PH, logoJpeg);
}

/* ---------- montagem do arquivo PDF ---------- */
function montarPdf(conteudos, PW, PH, logo) {
  const enc = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  const objs = []; // cada item: array de partes (string latin-1 ou Uint8Array)
  const add = partes => { objs.push(partes); return objs.length; };
  const catalogo = add(null), paginasId = add(null);
  const f1 = add(["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]);
  const f2 = add(["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"]);
  const f3 = add(["<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>"]);
  let img = 0;
  if (logo) img = add([`<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n`, logo.bytes, "\nendstream"]);
  const recursos = `<< /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >>${img ? ` /XObject << /Logo ${img} 0 R >>` : ""} >>`;
  const kids = conteudos.map(c => {
    const s = add([`<< /Length ${c.length} >>\nstream\n`, c, "\nendstream"]);
    return add([`<< /Type /Page /Parent ${paginasId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${recursos} /Contents ${s} 0 R >>`]);
  });
  objs[catalogo - 1] = [`<< /Type /Catalog /Pages ${paginasId} 0 R >>`];
  objs[paginasId - 1] = [`<< /Type /Pages /Kids [${kids.map(k => k + " 0 R").join(" ")}] /Count ${kids.length} >>`];

  const partes = [enc("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  let off = partes[0].length;
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(off);
    const bloco = [enc(`${i + 1} 0 obj\n`), ...o.map(p => typeof p === "string" ? enc(p) : p), enc("\nendobj\n")];
    bloco.forEach(b => { partes.push(b); off += b.length; });
  });
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  xref += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${off}\n%%EOF\n`;
  partes.push(enc(xref));
  return new Blob(partes, { type: "application/pdf" });
}

// Converte uma imagem (ex.: logo.png) em JPEG para o PDF. Fundo branco por causa da transparência.
export function carregarLogoJpeg(src, lado = 240) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      try {
        const cv = document.createElement("canvas"); cv.width = cv.height = lado;
        const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, lado, lado); cx.drawImage(im, 0, 0, lado, lado);
        const b64 = cv.toDataURL("image/jpeg", 0.92).split(",")[1], bin = atob(b64);
        const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        res({ w: lado, h: lado, bytes });
      } catch { res(null); }
    };
    im.onerror = () => res(null);
    im.src = src;
  });
}
