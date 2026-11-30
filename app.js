(function () {
  "use strict";

  // ---------- Constantes ----------
  const FLUXO = ["Novo", "Aprovado", "Em Produção", "Pronto", "Entregue"];
  const PRIORIDADES = ["Normal", "Alta", "Urgente"];
  const UNIDADES = ["un", "chapa", "m", "m²", "kg", "L", "cx", "par", "pct"];
  const CATEGORIAS_PADRAO = ["Chapas", "Ferragens", "Fixação", "Acabamento", "Produto acabado"];
  const ABERTO = (s) => s !== "Entregue" && s !== "Cancelado";
  const cfg = window.APP_CONFIG || {};

  const S = {
    setores: [], produtos: [], pedidos: [], movimentacoes: [], usuario: "",
    fPed: { busca: "", setor: "", status: "abertos" },
    fEst: { busca: "", categoria: "", baixo: false, inativos: false },
  };

  // ---------- Utilidades ----------
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const agora = () => new Date().toISOString();
  const fmtNum = (n) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const fmtData = (d) => {
    if (!d) return "—";
    const [a, m, dia] = String(d).slice(0, 10).split("-");
    return `${dia}/${m}/${a}`;
  };
  const fmtDataHora = (iso) => iso
    ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
  const hojeISO = () => {
    const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };
  const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nomeSetor = (id) => (S.setores.find((s) => s.id === id) || {}).nome || "—";
  const produto = (id) => S.produtos.find((p) => p.id === id);
  const usuario = () => S.usuario || "Usuário";
  const nomeItem = (it) => it.produto_id ? ((produto(it.produto_id) || {}).nome || it.nome || "Produto removido") : (it.descricao || "Item sob medida");
  const unidadeItem = (it) => it.produto_id ? ((produto(it.produto_id) || {}).unidade || it.unidade || "") : (it.unidade || "un");

  function saldos() {
    const m = {};
    for (const mv of S.movimentacoes) {
      m[mv.produto_id] = (m[mv.produto_id] || 0) + (mv.tipo === "entrada" ? 1 : -1) * Number(mv.quantidade || 0);
    }
    return m;
  }
  const badge = (s) => `<span class="badge st-${semAcento(s).replace(/\s+/g, "-")}">${esc(s)}</span>`;
  const prio = (p) => p && p !== "Normal" ? `<span class="badge pr-${semAcento(p)}">${esc(p)}</span>` : `<span class="muted">Normal</span>`;
  const opcoes = (lista, sel) => lista.map((v) => `<option ${v === sel ? "selected" : ""}>${esc(v)}</option>`).join("");
  const resumoItens = (itens) => {
    const t = (itens || []).map((it) => `${fmtNum(it.quantidade)} ${unidadeItem(it)} ${nomeItem(it)}`);
    return t.length > 2 ? `${esc(t.slice(0, 2).join("; "))} <span class="muted">+${t.length - 2}</span>` : esc(t.join("; "));
  };
  const atrasado = (p) => ABERTO(p.status) && p.data_necessidade && p.data_necessidade < hojeISO();

  function toast(msg, tipo) {
    const el = document.createElement("div");
    el.className = "toast" + (tipo ? " " + tipo : "");
    el.textContent = msg;
    $("#toasts").appendChild(el);
    setTimeout(() => el.remove(), tipo === "erro" ? 7000 : 3500);
  }
  async function tentar(fn) {
    try { return await fn(); }
    catch (e) { console.error(e); toast("Erro: " + (e.message || e), "erro"); return undefined; }
  }

  const dlg = $("#modal");
  function abrirModal(html, aoMontar) {
    $("#modal-corpo").innerHTML = html;
    if (!dlg.open) dlg.showModal();
    if (aoMontar) aoMontar($("#modal-corpo"));
  }
  const fecharModal = () => dlg.open && dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) fecharModal(); });
  const topoModal = (titulo) => `<header class="modal-topo"><h2>${titulo}</h2><button type="button" class="x" data-acao="fechar" aria-label="Fechar">×</button></header>`;

  // ---------- Dados ----------
  async function carregar() {
    const [setores, produtos, pedidos, movimentacoes] = await Promise.all(DB.TABELAS.map((t) => DB.listar(t)));
    Object.assign(S, { setores, produtos, pedidos, movimentacoes });
    S.setores.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }
  const trocar = (lista, r) => { const i = lista.findIndex((x) => x.id === r.id); if (i >= 0) lista[i] = r; else lista.push(r); };

  // ---------- Roteamento ----------
  const ROTAS = { painel: vPainel, pedidos: vPedidos, estoque: vEstoque, setores: vSetores, config: vConfig };
  function rota() { const r = location.hash.slice(1); return ROTAS[r] ? r : "painel"; }
  function render() {
    const r = rota();
    $$("#menu a").forEach((a) => a.classList.toggle("ativo", a.getAttribute("href") === "#" + r));
    ROTAS[r]();
  }
  window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

  // ---------- Painel ----------
  function vPainel() {
    const sal = saldos();
    const abertos = S.pedidos.filter((p) => ABERTO(p.status));
    const baixos = S.produtos.filter((p) => p.ativo !== false && (sal[p.id] || 0) <= Number(p.estoque_minimo || 0));
    const urgentes = abertos.filter((p) => p.prioridade === "Urgente").length;
    const atrasados = abertos.filter(atrasado).length;
    const porSetor = S.setores.map((s) => ({ s, n: abertos.filter((p) => p.setor_id === s.id).length })).sort((a, b) => b.n - a.n);
    const max = Math.max(1, ...porSetor.map((x) => x.n));
    const recentes = [...S.pedidos].sort((a, b) => (b.numero || 0) - (a.numero || 0)).slice(0, 6);
    const kpi = (rot, val, alvo, alerta) => `<a class="kpi ${alerta ? "alerta" : ""}" href="${alvo}"><div class="rot">${rot}</div><div class="val">${val}</div></a>`;

    $("#view").innerHTML = `
      ${avisoLocal()}
      <div class="kpis">
        ${kpi("Pedidos em aberto", abertos.length, "#pedidos")}
        ${kpi("Urgentes", urgentes, "#pedidos", urgentes > 0)}
        ${kpi("Atrasados", atrasados, "#pedidos", atrasados > 0)}
        ${kpi("Itens com estoque baixo", baixos.length, "#estoque", baixos.length > 0)}
      </div>
      <div class="grid2">
        <section class="card">
          <h2>Pedidos em Aberto por Setor</h2>
          <div class="barras">
            ${porSetor.length ? porSetor.map(({ s, n }) => `
              <button class="barra" data-acao="filtrar-setor" data-id="${s.id}">
                <span class="nome">${esc(s.nome)}</span>
                <span class="trilho"><span class="cheio" style="width:${(n / max) * 100}%"></span></span>
                <span class="n">${n}</span>
              </button>`).join("") : `<p class="muted">Cadastre os setores na aba Setores.</p>`}
          </div>
        </section>
        <section class="card">
          <h2>Andamento</h2>
          <div class="fluxo">
            ${FLUXO.slice(0, 4).map((st) => `<div class="etapa"><div class="n">${abertos.filter((p) => p.status === st).length}</div><div class="r">${st}</div></div>`).join("")}
          </div>
          <p class="muted" style="margin:14px 0 0">Entregues: ${S.pedidos.filter((p) => p.status === "Entregue").length} · Cancelados: ${S.pedidos.filter((p) => p.status === "Cancelado").length}</p>
        </section>
      </div>
      <section class="card">
        <h2>Estoque Baixo</h2>
        ${baixos.length ? `<div class="tabela-wrap"><table>
          <thead><tr><th>Código</th><th>Produto</th><th class="num">Saldo</th><th class="num">Mínimo</th><th></th></tr></thead>
          <tbody>${baixos.map((p) => `<tr>
            <td>${esc(p.codigo)}</td><td>${esc(p.nome)}</td>
            <td class="num ${(sal[p.id] || 0) < 0 ? "neg" : ""}">${fmtNum(sal[p.id])} ${esc(p.unidade)}</td>
            <td class="num">${fmtNum(p.estoque_minimo)} ${esc(p.unidade)}</td>
            <td class="num"><button class="btn sec peq" data-acao="mov" data-tipo="entrada" data-id="${p.id}">Dar Entrada</button></td>
          </tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nenhum item abaixo do estoque mínimo.</p>`}
      </section>
      <section class="card">
        <div class="ferramentas"><h2 style="margin:0">Pedidos Recentes</h2><span class="espaco"></span><button class="btn" data-acao="novo-pedido">+ Novo Pedido</button></div>
        ${tabelaPedidos(recentes)}
      </section>`;
  }

  function avisoLocal() {
    if (DB.remoto) return "";
    return `<div class="aviso"><strong>Modo local:</strong> os dados ficam salvos só neste navegador e começam com exemplos.
      Para várias pessoas usarem juntas, conecte o banco na nuvem (veja <a href="#config">Configurações</a>).</div>`;
  }

  // ---------- Pedidos ----------
  function tabelaPedidos(lista) {
    if (!lista.length) return `<p class="vazio">Nenhum pedido encontrado.</p>`;
    return `<div class="tabela-wrap"><table class="larga ped">
      <thead><tr><th>Nº</th><th>Criado</th><th>Setor</th><th>Solicitante</th><th>Itens</th><th>Necessário até</th><th>Prioridade</th><th>Status</th></tr></thead>
      <tbody>${lista.map((p) => `<tr class="click" data-acao="ver-pedido" data-id="${p.id}">
        <td><strong>${p.numero ?? ""}</strong></td>
        <td>${p.created_at ? new Date(p.created_at).toLocaleDateString("pt-BR") : "—"}</td>
        <td>${esc(nomeSetor(p.setor_id))}</td>
        <td>${esc(p.solicitante)}</td>
        <td>${resumoItens(p.itens)}</td>
        <td class="${atrasado(p) ? "neg" : ""}">${fmtData(p.data_necessidade)}${atrasado(p) ? " · atrasado" : ""}</td>
        <td>${prio(p.prioridade)}</td>
        <td>${badge(p.status)}</td>
      </tr>`).join("")}</tbody></table></div>`;
  }

  function vPedidos() {
    const f = S.fPed;
    $("#view").innerHTML = `
      ${avisoLocal()}
      <div class="ferramentas">
        <h1 style="margin:0">Pedidos</h1><span class="espaco"></span>
        <button class="btn" data-acao="novo-pedido">+ Novo Pedido</button>
      </div>
      <div class="chips" id="chips-setor"></div>
      <div class="ferramentas">
        <input type="search" id="p-busca" placeholder="Buscar por nº, solicitante, item ou observação" value="${esc(f.busca)}">
        <select id="p-status">
          <option value="abertos">Em aberto</option>
          <option value="">Todos os status</option>
          ${[...FLUXO, "Cancelado"].map((s) => `<option value="${s}">${s}</option>`).join("")}
        </select>
      </div>
      <section class="card" id="lista-pedidos"></section>`;
    $("#p-status").value = f.status;
    $("#p-busca").addEventListener("input", (e) => { f.busca = e.target.value; listaPedidos(); });
    $("#p-status").addEventListener("change", (e) => { f.status = e.target.value; listaPedidos(); });
    listaPedidos();
  }

  function listaPedidos() {
    const f = S.fPed;
    const passaStatus = (p) => f.status === "abertos" ? ABERTO(p.status) : (!f.status || p.status === f.status);
    const termo = semAcento(f.busca.trim());
    const passaBusca = (p) => !termo || semAcento([p.numero, p.solicitante, p.observacao, nomeSetor(p.setor_id),
      ...(p.itens || []).map((it) => `${nomeItem(it)} ${it.medidas || ""} ${it.acabamento || ""}`)].join(" ")).includes(termo);
    const base = S.pedidos.filter((p) => passaStatus(p) && passaBusca(p));
    const chip = (id, nome, n) => `<button class="chip ${f.setor === id ? "ativo" : ""}" data-acao="chip-setor" data-id="${id}">${esc(nome)}<span class="c">${n}</span></button>`;
    $("#chips-setor").innerHTML = chip("", "Todos os setores", base.length) +
      S.setores.map((s) => chip(s.id, s.nome, base.filter((p) => p.setor_id === s.id).length)).join("");
    const ordemPrio = { Urgente: 0, Alta: 1, Normal: 2 };
    const lista = base.filter((p) => !f.setor || p.setor_id === f.setor).sort((a, b) =>
      (ABERTO(b.status) - ABERTO(a.status)) || ((ordemPrio[a.prioridade] ?? 2) - (ordemPrio[b.prioridade] ?? 2)) || ((b.numero || 0) - (a.numero || 0)));
    $("#lista-pedidos").innerHTML = tabelaPedidos(lista);
  }

  function linhaItem(it) {
    it = it || {};
    const sob = !it.produto_id && it.descricao !== undefined;
    const prods = S.produtos.filter((p) => p.ativo !== false || p.id === it.produto_id)
      .sort((a, b) => (a.codigo || a.nome).localeCompare(b.codigo || b.nome, "pt-BR"));
    return `<div class="item">
      <label>Produto
        <select name="produto_id" required>
          <option value="">Selecione…</option>
          ${prods.map((p) => `<option value="${p.id}" ${p.id === it.produto_id ? "selected" : ""}>${esc(p.codigo ? p.codigo + " · " : "")}${esc(p.nome)}</option>`).join("")}
          <option value="sob" ${sob ? "selected" : ""}>Sob medida (fora do catálogo)</option>
        </select>
      </label>
      <label>Qtd. <input type="number" name="quantidade" min="0.001" step="any" required value="${esc(it.quantidade ?? 1)}"></label>
      <label>Medidas <input name="medidas" placeholder="Ex.: 120 x 70 x 35 cm" value="${esc(it.medidas)}"></label>
      <label>Acabamento <input name="acabamento" placeholder="Ex.: MDF Carvalho" value="${esc(it.acabamento)}"></label>
      <button type="button" class="x" data-acao="rm-item" title="Remover item" aria-label="Remover item">×</button>
      <label class="desc" ${sob ? "" : "hidden"}>Descrição do item sob medida
        <input name="descricao" placeholder="Ex.: Armário de cozinha 2 portas" value="${esc(it.descricao)}" ${sob ? "required" : ""}>
      </label>
      <span class="saldo-item"></span>
    </div>`;
  }

  function atualizarItem(el) {
    const v = $("[name=produto_id]", el).value;
    const desc = $(".desc", el);
    desc.hidden = v !== "sob";
    $("[name=descricao]", el).required = v === "sob";
    const p = produto(v);
    const sal = saldos();
    $(".saldo-item", el).textContent = p ? `Saldo em estoque: ${fmtNum(sal[p.id])} ${p.unidade}` : (v === "sob" ? "Item fabricado sob medida: não baixa estoque." : "");
  }

  function formPedido(p) {
    const ed = Boolean(p);
    const d = p || { setor_id: S.fPed.setor || "", solicitante: S.usuario, prioridade: "Normal", data_necessidade: "", observacao: "", itens: [] };
    abrirModal(`
      <form id="f-pedido" class="form">
        ${topoModal(ed ? `Editar Pedido Nº ${d.numero}` : "Novo Pedido")}
        <div class="campos">
          <label>Setor
            <select name="setor_id" required><option value="">Selecione…</option>
              ${S.setores.map((s) => `<option value="${s.id}" ${s.id === d.setor_id ? "selected" : ""}>${esc(s.nome)}</option>`).join("")}
            </select>
          </label>
          <label>Solicitante <input name="solicitante" required value="${esc(d.solicitante)}"></label>
          <label>Prioridade <select name="prioridade">${opcoes(PRIORIDADES, d.prioridade)}</select></label>
          <label>Necessário até <input type="date" name="data_necessidade" value="${esc(d.data_necessidade || "")}"></label>
        </div>
        <h3>Itens</h3>
        <div class="itens" id="itens"></div>
        <button type="button" class="btn sec peq" data-acao="add-item">+ Adicionar Item</button>
        <label class="full">Observações <textarea name="observacao" rows="3" placeholder="Cliente, local de entrega, detalhes do projeto…">${esc(d.observacao)}</textarea></label>
        <footer class="modal-rodape">
          <button type="button" class="btn sec" data-acao="fechar">Cancelar</button>
          <button class="btn">${ed ? "Salvar Alterações" : "Criar Pedido"}</button>
        </footer>
      </form>`, (corpo) => {
      const box = $("#itens", corpo);
      (d.itens.length ? d.itens : [null]).forEach((it) => box.insertAdjacentHTML("beforeend", linhaItem(it)));
      $$(".item", box).forEach(atualizarItem);
      box.addEventListener("change", (e) => { if (e.target.name === "produto_id") atualizarItem(e.target.closest(".item")); });
      $("form", corpo).addEventListener("submit", (e) => { e.preventDefault(); salvarPedido(e.target, p); });
    });
  }

  async function salvarPedido(form, original) {
    const fd = new FormData(form);
    const itens = $$(".item", form).map((el) => {
      const v = $("[name=produto_id]", el).value;
      const p = produto(v);
      const it = {
        produto_id: p ? p.id : null,
        nome: p ? p.nome : "",
        unidade: p ? p.unidade : "un",
        quantidade: Number($("[name=quantidade]", el).value),
        medidas: $("[name=medidas]", el).value.trim(),
        acabamento: $("[name=acabamento]", el).value.trim(),
      };
      if (!p) it.descricao = $("[name=descricao]", el).value.trim();
      return it;
    });
    if (!itens.length) return toast("Adicione pelo menos um item ao pedido.", "erro");
    if (itens.some((it) => !(it.quantidade > 0))) return toast("A quantidade de cada item deve ser maior que zero.", "erro");
    const dados = {
      setor_id: fd.get("setor_id"),
      solicitante: String(fd.get("solicitante")).trim(),
      prioridade: fd.get("prioridade"),
      data_necessidade: fd.get("data_necessidade") || null,
      observacao: String(fd.get("observacao")).trim(),
      itens,
    };
    const btn = $("button:not([type=button])", form); btn.disabled = true;
    const r = await tentar(() => original
      ? DB.atualizar("pedidos", original.id, { ...dados, historico: [...(original.historico || []), { status: original.status, data: agora(), usuario: usuario(), nota: "Pedido editado" }] })
      : DB.inserir("pedidos", { ...dados, status: "Novo", historico: [{ status: "Novo", data: agora(), usuario: usuario(), nota: "Pedido criado" }] }));
    btn.disabled = false;
    if (!r) return;
    trocar(S.pedidos, r);
    toast(original ? `Pedido Nº ${r.numero} atualizado.` : `Pedido Nº ${r.numero} criado.`);
    render();
    verPedido(r.id);
  }

  function verPedido(id) {
    const p = S.pedidos.find((x) => x.id === id);
    if (!p) return;
    const sal = saldos();
    const i = FLUXO.indexOf(p.status);
    const prox = i >= 0 && i < FLUXO.length - 1 ? FLUXO[i + 1] : null;
    abrirModal(`
      ${topoModal(`Pedido Nº ${p.numero} ${badge(p.status)} ${p.prioridade !== "Normal" ? prio(p.prioridade) : ""}`)}
      <div class="meta">
        <div><div class="r">Setor</div><div class="v">${esc(nomeSetor(p.setor_id))}</div></div>
        <div><div class="r">Solicitante</div><div class="v">${esc(p.solicitante)}</div></div>
        <div><div class="r">Criado em</div><div class="v">${fmtDataHora(p.created_at)}</div></div>
        <div><div class="r">Necessário até</div><div class="v ${atrasado(p) ? "neg" : ""}">${fmtData(p.data_necessidade)}${atrasado(p) ? " (atrasado)" : ""}</div></div>
      </div>
      <h3>Itens</h3>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Item</th><th class="num">Qtd.</th><th>Medidas</th><th>Acabamento</th><th class="num">Saldo atual</th></tr></thead>
        <tbody>${(p.itens || []).map((it) => {
          const s = it.produto_id ? sal[it.produto_id] || 0 : null;
          const falta = s !== null && ABERTO(p.status) && s < Number(it.quantidade);
          return `<tr>
            <td>${esc(nomeItem(it))}${it.produto_id ? "" : ` <span class="badge">Sob medida</span>`}</td>
            <td class="num">${fmtNum(it.quantidade)} ${esc(unidadeItem(it))}</td>
            <td>${esc(it.medidas || "—")}</td>
            <td>${esc(it.acabamento || "—")}</td>
            <td class="num ${falta ? "neg" : ""}">${s === null ? "—" : fmtNum(s) + " " + esc(unidadeItem(it))}${falta ? " · insuficiente" : ""}</td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
      ${p.observacao ? `<h3 style="margin-top:18px">Observações</h3><p class="obs">${esc(p.observacao)}</p>` : `<div style="height:18px"></div>`}
      <h3>Histórico</h3>
      <ul class="linha-tempo">${(p.historico || []).map((h) => `
        <li><span class="q">${fmtDataHora(h.data)}</span><span>${badge(h.status)} ${esc(h.nota || "")} <span class="muted">— ${esc(h.usuario || "")}</span></span></li>`).join("")}
      </ul>
      <footer class="modal-rodape">
        ${p.status === "Novo" || p.status === "Cancelado" ? `<button class="btn perigo" data-acao="excluir-pedido" data-id="${p.id}">Excluir</button>` : ""}
        ${ABERTO(p.status) ? `<button class="btn perigo" data-acao="cancelar-pedido" data-id="${p.id}">Cancelar Pedido</button>` : ""}
        <span class="espaco"></span>
        <button class="btn sec" data-acao="imprimir" data-id="${p.id}">Imprimir</button>
        ${p.status === "Novo" ? `<button class="btn sec" data-acao="editar-pedido" data-id="${p.id}">Editar</button>` : ""}
        ${prox ? `<button class="btn" data-acao="avancar" data-id="${p.id}">Marcar como ${prox}</button>` : ""}
      </footer>`);
  }

  async function avancar(id) {
    const p = S.pedidos.find((x) => x.id === id);
    const prox = FLUXO[FLUXO.indexOf(p.status) + 1];
    if (!prox) return;
    let nota = "";
    if (prox === "Entregue") {
      const sal = saldos();
      const doEstoque = (p.itens || []).filter((it) => it.produto_id && produto(it.produto_id));
      const faltando = doEstoque.filter((it) => (sal[it.produto_id] || 0) < Number(it.quantidade));
      const msg = doEstoque.length
        ? `Marcar o pedido Nº ${p.numero} como Entregue?\n\nIsso dá baixa no estoque de ${doEstoque.length} item(ns).` +
          (faltando.length ? `\n\nATENÇÃO: estoque insuficiente para:\n- ${faltando.map(nomeItem).join("\n- ")}\nO saldo ficará negativo.` : "")
        : `Marcar o pedido Nº ${p.numero} como Entregue?`;
      if (!confirm(msg)) return;
      const ok = await tentar(async () => {
        for (const it of doEstoque) {
          const mv = await DB.inserir("movimentacoes", {
            produto_id: it.produto_id, tipo: "saida", quantidade: Number(it.quantidade),
            motivo: `Pedido Nº ${p.numero} — ${nomeSetor(p.setor_id)}`, pedido_id: p.id, usuario: usuario(),
          });
          S.movimentacoes.push(mv);
        }
        return true;
      });
      if (!ok) return;
      if (doEstoque.length) nota = "Baixa no estoque realizada";
    }
    const r = await tentar(() => DB.atualizar("pedidos", p.id, {
      status: prox, historico: [...(p.historico || []), { status: prox, data: agora(), usuario: usuario(), nota }],
    }));
    if (!r) return;
    trocar(S.pedidos, r);
    toast(`Pedido Nº ${r.numero}: ${prox}.`);
    render(); verPedido(r.id);
  }

  async function cancelarPedido(id) {
    const p = S.pedidos.find((x) => x.id === id);
    const motivo = prompt(`Cancelar o pedido Nº ${p.numero}?\nInforme o motivo (opcional):`, "");
    if (motivo === null) return;
    const r = await tentar(() => DB.atualizar("pedidos", p.id, {
      status: "Cancelado", historico: [...(p.historico || []), { status: "Cancelado", data: agora(), usuario: usuario(), nota: motivo.trim() }],
    }));
    if (!r) return;
    trocar(S.pedidos, r); toast(`Pedido Nº ${r.numero} cancelado.`); render(); verPedido(r.id);
  }

  async function excluirPedido(id) {
    const p = S.pedidos.find((x) => x.id === id);
    if (!confirm(`Excluir definitivamente o pedido Nº ${p.numero}? Esta ação não pode ser desfeita.`)) return;
    if ((await tentar(() => DB.excluir("pedidos", id).then(() => true))) !== true) return;
    S.pedidos = S.pedidos.filter((x) => x.id !== id);
    fecharModal(); toast(`Pedido Nº ${p.numero} excluído.`); render();
  }

  function imprimir(id) {
    const p = S.pedidos.find((x) => x.id === id);
    $("#impressao").innerHTML = `
      <h1>${esc(cfg.empresa || "Empresa")} — Pedido Nº ${p.numero}</h1>
      <p><strong>Setor:</strong> ${esc(nomeSetor(p.setor_id))} &nbsp; <strong>Solicitante:</strong> ${esc(p.solicitante)} &nbsp;
      <strong>Prioridade:</strong> ${esc(p.prioridade)} &nbsp; <strong>Status:</strong> ${esc(p.status)}</p>
      <p><strong>Criado em:</strong> ${fmtDataHora(p.created_at)} &nbsp; <strong>Necessário até:</strong> ${fmtData(p.data_necessidade)}</p>
      <table><thead><tr><th>Item</th><th>Qtd.</th><th>Medidas</th><th>Acabamento</th><th>Conferido</th></tr></thead>
      <tbody>${(p.itens || []).map((it) => `<tr><td>${esc(nomeItem(it))}</td><td>${fmtNum(it.quantidade)} ${esc(unidadeItem(it))}</td><td>${esc(it.medidas || "")}</td><td>${esc(it.acabamento || "")}</td><td></td></tr>`).join("")}</tbody></table>
      ${p.observacao ? `<p><strong>Observações:</strong> ${esc(p.observacao)}</p>` : ""}
      <div class="assin"><div>Solicitante</div><div>Responsável pela entrega</div></div>`;
    fecharModal();
    setTimeout(() => window.print(), 50);
  }

  // ---------- Estoque ----------
  function vEstoque() {
    const f = S.fEst;
    const cats = [...new Set([...CATEGORIAS_PADRAO, ...S.produtos.map((p) => p.categoria).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "pt-BR"));
    $("#view").innerHTML = `
      ${avisoLocal()}
      <div class="ferramentas">
        <h1 style="margin:0">Estoque</h1><span class="espaco"></span>
        <button class="btn" data-acao="novo-produto">+ Novo Produto</button>
      </div>
      <div class="ferramentas">
        <input type="search" id="e-busca" placeholder="Buscar por código ou nome" value="${esc(f.busca)}">
        <select id="e-cat"><option value="">Todas as categorias</option>${cats.map((c) => `<option ${c === f.categoria ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <label class="check"><input type="checkbox" id="e-baixo" ${f.baixo ? "checked" : ""}> Só estoque baixo</label>
        <label class="check"><input type="checkbox" id="e-inat" ${f.inativos ? "checked" : ""}> Mostrar inativos</label>
      </div>
      <section class="card" id="lista-estoque"></section>
      <section class="card">
        <h2>Últimas Movimentações</h2>
        <div id="lista-mov"></div>
      </section>`;
    $("#e-busca").addEventListener("input", (e) => { f.busca = e.target.value; listaEstoque(); });
    $("#e-cat").addEventListener("change", (e) => { f.categoria = e.target.value; listaEstoque(); });
    $("#e-baixo").addEventListener("change", (e) => { f.baixo = e.target.checked; listaEstoque(); });
    $("#e-inat").addEventListener("change", (e) => { f.inativos = e.target.checked; listaEstoque(); });
    listaEstoque();
    const movs = [...S.movimentacoes].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 40);
    $("#lista-mov").innerHTML = movs.length ? `<div class="tabela-wrap"><table>
      <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="num">Qtd.</th><th>Motivo</th><th>Usuário</th></tr></thead>
      <tbody>${movs.map((m) => { const p = produto(m.produto_id) || {}; return `<tr>
        <td>${fmtDataHora(m.created_at)}</td><td>${esc(p.nome || "—")}</td>
        <td>${m.tipo === "entrada" ? `<span class="badge sit-ok">Entrada</span>` : `<span class="badge sit-baixo">Saída</span>`}</td>
        <td class="num">${fmtNum(m.quantidade)} ${esc(p.unidade || "")}</td><td>${esc(m.motivo || "")}</td><td>${esc(m.usuario || "")}</td>
      </tr>`; }).join("")}</tbody></table></div>` : `<p class="vazio">Nenhuma movimentação ainda.</p>`;
  }

  function listaEstoque() {
    const f = S.fEst;
    const sal = saldos();
    const termo = semAcento(f.busca.trim());
    const lista = S.produtos.filter((p) =>
      (f.inativos || p.ativo !== false) &&
      (!f.categoria || p.categoria === f.categoria) &&
      (!termo || semAcento(`${p.codigo} ${p.nome}`).includes(termo)) &&
      (!f.baixo || (p.ativo !== false && (sal[p.id] || 0) <= Number(p.estoque_minimo || 0)))
    ).sort((a, b) => (a.codigo || a.nome).localeCompare(b.codigo || b.nome, "pt-BR"));
    $("#lista-estoque").innerHTML = lista.length ? `<div class="tabela-wrap"><table class="larga">
      <thead><tr><th>Código</th><th>Produto</th><th>Categoria</th><th class="num">Saldo</th><th class="num">Mínimo</th><th>Situação</th><th></th></tr></thead>
      <tbody>${lista.map((p) => {
        const s = sal[p.id] || 0;
        const sit = p.ativo === false ? `<span class="badge sit-inativo">Inativo</span>`
          : s <= Number(p.estoque_minimo || 0) ? `<span class="badge sit-baixo">Baixo</span>` : `<span class="badge sit-ok">OK</span>`;
        return `<tr>
          <td>${esc(p.codigo)}</td><td>${esc(p.nome)}</td><td>${esc(p.categoria)}</td>
          <td class="num ${s < 0 ? "neg" : ""}"><strong>${fmtNum(s)}</strong> ${esc(p.unidade)}</td>
          <td class="num">${fmtNum(p.estoque_minimo)}</td><td>${sit}</td>
          <td><div class="acoes">
            <button class="btn sec peq" data-acao="mov" data-tipo="entrada" data-id="${p.id}">Entrada</button>
            <button class="btn sec peq" data-acao="mov" data-tipo="saida" data-id="${p.id}">Saída</button>
            <button class="btn sec peq" data-acao="mov" data-tipo="ajuste" data-id="${p.id}">Ajustar</button>
            <button class="btn sec peq" data-acao="editar-produto" data-id="${p.id}">Editar</button>
          </div></td>
        </tr>`;
      }).join("")}</tbody></table></div>` : `<p class="vazio">Nenhum produto encontrado.</p>`;
  }

  function formProduto(p) {
    const ed = Boolean(p);
    const d = p || { codigo: "", nome: "", categoria: "", unidade: "un", estoque_minimo: 0, ativo: true };
    const cats = [...new Set([...CATEGORIAS_PADRAO, ...S.produtos.map((x) => x.categoria).filter(Boolean)])];
    const usado = ed && (S.movimentacoes.some((m) => m.produto_id === p.id) || S.pedidos.some((x) => (x.itens || []).some((it) => it.produto_id === p.id)));
    abrirModal(`
      <form class="form">
        ${topoModal(ed ? "Editar Produto" : "Novo Produto")}
        <div class="campos">
          <label>Código <input name="codigo" value="${esc(d.codigo)}" placeholder="Ex.: CH-004"></label>
          <label style="grid-column: span 2">Nome <input name="nome" required value="${esc(d.nome)}" placeholder="Ex.: Chapa MDF Preto 15 mm"></label>
          <label>Categoria <input name="categoria" list="lista-cat" value="${esc(d.categoria)}"></label>
          <datalist id="lista-cat">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
          <label>Unidade <select name="unidade">${opcoes([...new Set([...UNIDADES, d.unidade])], d.unidade)}</select></label>
          <label>Estoque mínimo <input type="number" name="estoque_minimo" min="0" step="any" value="${esc(d.estoque_minimo)}"></label>
          ${ed ? "" : `<label>Saldo inicial <input type="number" name="saldo_inicial" min="0" step="any" value="0"></label>`}
        </div>
        ${ed ? `<label class="check"><input type="checkbox" name="ativo" ${d.ativo !== false ? "checked" : ""}> Produto ativo (aparece nos pedidos)</label>` : ""}
        <footer class="modal-rodape">
          ${ed ? (usado
            ? `<span class="muted" style="font-size:13px">Produto com histórico: para tirar de uso, desmarque "ativo".</span>`
            : `<button type="button" class="btn perigo" data-acao="excluir-produto" data-id="${p.id}">Excluir</button>`) : ""}
          <span class="espaco"></span>
          <button type="button" class="btn sec" data-acao="fechar">Cancelar</button>
          <button class="btn">Salvar</button>
        </footer>
      </form>`, (corpo) => {
      $("form", corpo).addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const dados = {
          codigo: String(fd.get("codigo")).trim(), nome: String(fd.get("nome")).trim(),
          categoria: String(fd.get("categoria")).trim(), unidade: fd.get("unidade"),
          estoque_minimo: Number(fd.get("estoque_minimo") || 0),
        };
        if (ed) dados.ativo = fd.get("ativo") === "on";
        const r = await tentar(() => ed ? DB.atualizar("produtos", p.id, dados) : DB.inserir("produtos", { ...dados, ativo: true }));
        if (!r) return;
        trocar(S.produtos, r);
        const ini = Number(fd.get("saldo_inicial") || 0);
        if (!ed && ini > 0) {
          const mv = await tentar(() => DB.inserir("movimentacoes", { produto_id: r.id, tipo: "entrada", quantidade: ini, motivo: "Saldo inicial", usuario: usuario() }));
          if (mv) S.movimentacoes.push(mv);
        }
        fecharModal(); toast(ed ? "Produto atualizado." : "Produto cadastrado."); render();
      });
    });
  }

  async function excluirProduto(id) {
    const p = produto(id);
    if (!confirm(`Excluir o produto "${p.nome}"?`)) return;
    if ((await tentar(() => DB.excluir("produtos", id).then(() => true))) !== true) return;
    S.produtos = S.produtos.filter((x) => x.id !== id);
    fecharModal(); toast("Produto excluído."); render();
  }

  function formMov(id, tipo) {
    const p = produto(id);
    const s = saldos()[id] || 0;
    const titulo = { entrada: "Entrada de Estoque", saida: "Saída de Estoque", ajuste: "Ajuste de Inventário" }[tipo];
    abrirModal(`
      <form class="form">
        ${topoModal(titulo)}
        <p><strong>${esc(p.nome)}</strong><br><span class="muted">Saldo atual: ${fmtNum(s)} ${esc(p.unidade)}</span></p>
        <div class="campos">
          <label>${tipo === "ajuste" ? "Saldo contado (real)" : "Quantidade"} (${esc(p.unidade)})
            <input type="number" name="q" ${tipo === "ajuste" ? "" : 'min="0.001"'} step="any" required autofocus></label>
          <label style="grid-column: span 2">Motivo
            <input name="motivo" placeholder="${tipo === "entrada" ? "Ex.: Compra NF 1234 — Fornecedor X" : tipo === "saida" ? "Ex.: Uso na produção, perda, devolução" : "Ex.: Contagem de inventário"}"></label>
        </div>
        <footer class="modal-rodape">
          <button type="button" class="btn sec" data-acao="fechar">Cancelar</button>
          <button class="btn">Registrar</button>
        </footer>
      </form>`, (corpo) => {
      $("form", corpo).addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const q = Number(fd.get("q"));
        let motivo = String(fd.get("motivo")).trim();
        let mtipo = tipo, mq = q;
        if (tipo === "ajuste") {
          const delta = q - s;
          if (delta === 0) { fecharModal(); return toast("O saldo já está correto."); }
          mtipo = delta > 0 ? "entrada" : "saida"; mq = Math.abs(delta);
          motivo = `Ajuste de inventário (${fmtNum(s)} → ${fmtNum(q)})` + (motivo ? ` — ${motivo}` : "");
        } else if (!(q > 0)) return toast("Informe uma quantidade maior que zero.", "erro");
        if (mtipo === "saida" && tipo === "saida" && mq > s && !confirm("A saída é maior que o saldo atual. O saldo ficará negativo. Continuar?")) return;
        const mv = await tentar(() => DB.inserir("movimentacoes", { produto_id: id, tipo: mtipo, quantidade: mq, motivo, usuario: usuario() }));
        if (!mv) return;
        S.movimentacoes.push(mv);
        fecharModal(); toast("Movimentação registrada."); render();
      });
    });
  }

  // ---------- Setores ----------
  function vSetores() {
    $("#view").innerHTML = `
      ${avisoLocal()}
      <div class="ferramentas"><h1 style="margin:0">Setores</h1></div>
      <form class="ferramentas" id="f-setor">
        <input name="nome" placeholder="Nome do novo setor" required style="max-width:320px">
        <button class="btn">+ Adicionar Setor</button>
      </form>
      <div class="setores">${S.setores.map((s) => {
        const ps = S.pedidos.filter((p) => p.setor_id === s.id);
        const ab = ps.filter((p) => ABERTO(p.status)).length;
        return `<div class="setor">
          <h3>${esc(s.nome)}</h3>
          <div class="muted">${ab} em aberto · ${ps.length} no total</div>
          <div class="acoes">
            <button class="btn sec peq" data-acao="filtrar-setor" data-id="${s.id}">Ver Pedidos</button>
            <button class="btn sec peq" data-acao="renomear-setor" data-id="${s.id}">Renomear</button>
            ${ps.length ? "" : `<button class="btn perigo peq" data-acao="excluir-setor" data-id="${s.id}">Excluir</button>`}
          </div>
        </div>`;
      }).join("") || `<p class="muted">Nenhum setor cadastrado.</p>`}</div>`;
    $("#f-setor").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nome = String(new FormData(e.target).get("nome")).trim();
      if (S.setores.some((s) => semAcento(s.nome) === semAcento(nome))) return toast("Já existe um setor com esse nome.", "erro");
      const r = await tentar(() => DB.inserir("setores", { nome }));
      if (!r) return;
      S.setores.push(r); S.setores.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      toast("Setor adicionado."); render();
    });
  }

  // ---------- Configurações ----------
  function vConfig() {
    $("#view").innerHTML = `
      <h1>Configurações</h1>
      <section class="card">
        <h2>Armazenamento dos Dados</h2>
        ${DB.remoto
          ? `<p>Conectado ao banco na nuvem (Supabase). Todos os usuários veem os mesmos dados.</p>
             <p>Você está conectado como <strong>${esc(S.usuario)}</strong>.</p>
             <button class="btn sec" data-acao="sair">Sair</button>`
          : `<p><strong>Modo local:</strong> os dados ficam salvos só neste navegador, neste computador. Limpar os dados do navegador apaga tudo, então faça backups.</p>
             <p>Para várias pessoas usarem o sistema ao mesmo tempo, siga o passo a passo do arquivo <strong>README.md</strong> do repositório para criar o banco gratuito no Supabase e preencher o <code>config.js</code>.</p>
             <label style="max-width:360px">Seu nome (aparece no histórico dos pedidos)
               <input id="c-nome" value="${esc(S.usuario)}" placeholder="Ex.: Daniel"></label>`}
      </section>
      <section class="card">
        <h2>Backup</h2>
        <p class="muted">Baixe uma cópia de todos os dados (setores, produtos, pedidos e movimentações) em arquivo JSON.</p>
        <div class="acoes">
          <button class="btn sec" data-acao="exportar">Baixar Backup</button>
          ${DB.remoto ? "" : `
            <label class="btn sec" style="display:inline-flex">Restaurar Backup<input type="file" id="c-import" accept="application/json,.json" hidden></label>
            <button class="btn perigo" data-acao="restaurar-exemplo">Voltar aos Dados de Exemplo</button>`}
        </div>
      </section>`;
    const nome = $("#c-nome");
    if (nome) nome.addEventListener("change", () => { S.usuario = nome.value.trim(); localStorage.setItem("usuario-nome", S.usuario); toast("Nome salvo."); });
    const imp = $("#c-import");
    if (imp) imp.addEventListener("change", async () => {
      const arq = imp.files[0]; if (!arq) return;
      if (!confirm("Restaurar este backup? Os dados atuais deste navegador serão substituídos.")) return;
      await tentar(async () => { DB.importarLocal(JSON.parse(await arq.text())); await carregar(); toast("Backup restaurado."); render(); });
    });
  }

  // ---------- Ações (cliques) ----------
  const ACOES = {
    fechar: fecharModal,
    atualizar: async () => { if ((await tentar(() => carregar().then(() => true))) === true) { render(); toast("Dados atualizados."); } },
    "novo-pedido": () => {
      if (!S.setores.length) return toast("Cadastre pelo menos um setor antes de criar pedidos.", "erro");
      formPedido();
    },
    "ver-pedido": (d) => verPedido(d.id),
    "editar-pedido": (d) => formPedido(S.pedidos.find((p) => p.id === d.id)),
    avancar: (d) => avancar(d.id),
    "cancelar-pedido": (d) => cancelarPedido(d.id),
    "excluir-pedido": (d) => excluirPedido(d.id),
    imprimir: (d) => imprimir(d.id),
    "add-item": () => {
      const box = $("#itens");
      box.insertAdjacentHTML("beforeend", linhaItem(null));
      atualizarItem(box.lastElementChild);
      $("select", box.lastElementChild).focus();
    },
    "rm-item": (d, el) => {
      const box = $("#itens");
      if (box.children.length <= 1) return toast("O pedido precisa ter pelo menos um item.", "erro");
      el.closest(".item").remove();
    },
    "chip-setor": (d) => { S.fPed.setor = d.id; listaPedidos(); },
    "filtrar-setor": (d) => { S.fPed.setor = d.id; S.fPed.status = "abertos"; S.fPed.busca = ""; location.hash = "#pedidos"; if (rota() === "pedidos") render(); },
    "novo-produto": () => formProduto(),
    "editar-produto": (d) => formProduto(produto(d.id)),
    "excluir-produto": (d) => excluirProduto(d.id),
    mov: (d) => formMov(d.id, d.tipo),
    "renomear-setor": async (d) => {
      const s = S.setores.find((x) => x.id === d.id);
      const nome = (prompt("Novo nome do setor:", s.nome) || "").trim();
      if (!nome || nome === s.nome) return;
      const r = await tentar(() => DB.atualizar("setores", s.id, { nome }));
      if (r) { trocar(S.setores, r); S.setores.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")); toast("Setor renomeado."); render(); }
    },
    "excluir-setor": async (d) => {
      const s = S.setores.find((x) => x.id === d.id);
      if (!confirm(`Excluir o setor "${s.nome}"?`)) return;
      if ((await tentar(() => DB.excluir("setores", s.id).then(() => true))) !== true) return;
      S.setores = S.setores.filter((x) => x.id !== s.id); toast("Setor excluído."); render();
    },
    exportar: async () => {
      const dados = await tentar(() => DB.exportar());
      if (!dados) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `backup-pedidos-${hojeISO()}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    "restaurar-exemplo": async () => {
      if (!confirm("Apagar todos os dados deste navegador e voltar aos dados de exemplo?")) return;
      DB.restaurarExemplo(); await carregar(); toast("Dados de exemplo restaurados."); render();
    },
    sair: async () => { await tentar(() => DB.sair()); location.reload(); },
  };
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-acao]");
    if (!el || !ACOES[el.dataset.acao]) return;
    e.preventDefault();
    ACOES[el.dataset.acao](el.dataset, el);
  });

  // ---------- Início ----------
  function telaLogin() {
    $("#login").hidden = false; $("#app").hidden = true;
    $("#login-titulo").textContent = cfg.empresa ? `${cfg.empresa} · Pedidos` : "Controle de Pedidos";
    $("#f-login").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const erro = $("#login-erro"); erro.hidden = true;
      try { await DB.entrar(String(fd.get("email")).trim(), String(fd.get("senha"))); location.reload(); }
      catch (err) { erro.textContent = /invalid/i.test(err.message) ? "E-mail ou senha incorretos." : err.message; erro.hidden = false; }
    });
  }

  async function iniciar() {
    if (cfg.empresa) { $("#nome-empresa").textContent = cfg.empresa; document.title = `${cfg.empresa} · Pedidos`; }
    if (DB.remoto) {
      const sessao = await tentar(() => DB.sessao());
      if (!sessao) return telaLogin();
      S.usuario = sessao.user.email;
      $("#modo").textContent = S.usuario;
    } else {
      S.usuario = localStorage.getItem("usuario-nome") || "";
      $("#modo").textContent = "Modo local";
      $("#modo").classList.add("local");
    }
    $("#app").hidden = false;
    await tentar(carregar);
    render();
    if (DB.remoto) {
      const recarregar = () => {
        const ativo = document.activeElement;
        if (dlg.open || (ativo && ativo.closest("#view") && /INPUT|SELECT|TEXTAREA/.test(ativo.tagName))) return;
        carregar().then(render).catch(() => {});
      };
      setInterval(recarregar, 60000);
      window.addEventListener("focus", recarregar);
    }
  }
  iniciar();
})();
