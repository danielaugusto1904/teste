// Camada de dados: Supabase (nuvem) quando configurado, senão localStorage (modo local).
(function () {
  "use strict";
  const cfg = window.APP_CONFIG || {};
  const remoto = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const TABELAS = ["setores", "produtos", "pedidos", "movimentacoes"];
  const CHAVE = "controle-pedidos-marcenaria-v1";

  const novoId = () =>
    (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const agora = () => new Date().toISOString();

  // ---------- Dados de exemplo (só no modo local) ----------
  function exemplo() {
    const t = agora();
    const setores = ["Administrativo", "Comercial", "Produção", "Montagem", "Expedição"]
      .map((nome) => ({ id: novoId(), nome, created_at: t }));
    const sid = (n) => setores.find((s) => s.nome === n).id;
    const base = [
      ["CH-001", "Chapa MDF Branco 15 mm (2,75 x 1,85 m)", "Chapas", "chapa", 10, 24],
      ["CH-002", "Chapa MDF Branco 18 mm (2,75 x 1,85 m)", "Chapas", "chapa", 8, 6],
      ["CH-003", "Chapa MDF Carvalho 18 mm (2,75 x 1,85 m)", "Chapas", "chapa", 4, 9],
      ["AC-001", "Fita de Borda Branca 22 mm", "Acabamento", "m", 200, 450],
      ["AC-002", "Cola PVA para Madeira", "Acabamento", "kg", 10, 7],
      ["FE-001", "Dobradiça Curva 35 mm", "Ferragens", "un", 100, 80],
      ["FE-002", "Corrediça Telescópica 450 mm", "Ferragens", "par", 30, 42],
      ["FE-003", "Puxador Alumínio 128 mm", "Ferragens", "un", 50, 120],
      ["FX-001", "Parafuso 4,0 x 40 mm (cx 500 un)", "Fixação", "cx", 5, 12],
      ["PA-001", "Gaveteiro Volante 3 Gavetas", "Produto acabado", "un", 2, 3],
    ];
    const produtos = [];
    const movimentacoes = [];
    for (const [codigo, nome, categoria, unidade, minimo, saldo] of base) {
      const p = { id: novoId(), codigo, nome, categoria, unidade, estoque_minimo: minimo, ativo: true, created_at: t };
      produtos.push(p);
      movimentacoes.push({ id: novoId(), produto_id: p.id, tipo: "entrada", quantidade: saldo,
        motivo: "Saldo inicial", pedido_id: null, usuario: "Exemplo", created_at: t });
    }
    const pid = (c) => produtos.find((p) => p.codigo === c);
    const item = (c, q) => ({ produto_id: pid(c).id, nome: pid(c).nome, unidade: pid(c).unidade, quantidade: q, medidas: "", acabamento: "" });
    const pedidos = [
      { id: novoId(), numero: 1, setor_id: sid("Montagem"), solicitante: "Carlos", prioridade: "Normal",
        data_necessidade: null, observacao: "Reposição da bancada de montagem.", status: "Aprovado",
        itens: [item("FE-001", 40), item("FE-002", 10), item("FX-001", 2)],
        historico: [
          { status: "Novo", data: t, usuario: "Carlos", nota: "Pedido criado" },
          { status: "Aprovado", data: t, usuario: "Exemplo", nota: "" },
        ], created_at: t },
      { id: novoId(), numero: 2, setor_id: sid("Comercial"), solicitante: "Fernanda", prioridade: "Urgente",
        data_necessidade: null, observacao: "Cliente Sra. Ana: entrega combinada para sexta.", status: "Novo",
        itens: [
          { produto_id: null, descricao: "Armário de Cozinha 2 Portas", nome: "", unidade: "un", quantidade: 1,
            medidas: "120 x 70 x 35 cm", acabamento: "MDF Carvalho, puxador alumínio" },
          item("CH-003", 2),
        ],
        historico: [{ status: "Novo", data: t, usuario: "Fernanda", nota: "Pedido criado" }], created_at: t },
    ];
    return { setores, produtos, pedidos, movimentacoes };
  }

  // ---------- Modo local ----------
  function gravarLocal(d) { localStorage.setItem(CHAVE, JSON.stringify(d)); }
  function lerLocal() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { d = null; }
    if (!d) { d = exemplo(); gravarLocal(d); }
    for (const t of TABELAS) if (!Array.isArray(d[t])) d[t] = [];
    return d;
  }
  const local = {
    async listar(t) { return lerLocal()[t]; },
    async inserir(t, row) {
      const d = lerLocal();
      const r = { id: novoId(), created_at: agora(), ...row };
      if (t === "pedidos") r.numero = d.pedidos.reduce((m, p) => Math.max(m, p.numero || 0), 0) + 1;
      d[t].push(r); gravarLocal(d); return r;
    },
    async atualizar(t, id, patch) {
      const d = lerLocal();
      const r = d[t].find((x) => x.id === id);
      if (!r) throw new Error("Registro não encontrado.");
      Object.assign(r, patch); gravarLocal(d); return r;
    },
    async excluir(t, id) {
      const d = lerLocal();
      d[t] = d[t].filter((x) => x.id !== id);
      if (t === "produtos") d.movimentacoes = d.movimentacoes.filter((m) => m.produto_id !== id);
      gravarLocal(d);
    },
  };

  // ---------- Supabase ----------
  let sb = null;
  function cliente() {
    if (!sb) {
      if (!window.supabase) throw new Error("Não foi possível carregar a biblioteca do Supabase. Verifique a internet.");
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    }
    return sb;
  }
  const falha = (error) => { if (error) throw new Error(error.message || String(error)); };
  const nuvem = {
    async listar(t) {
      const out = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await cliente().from(t).select("*")
          .order("created_at").order("id").range(i, i + 999);
        falha(error); out.push(...data);
        if (data.length < 1000) break;
      }
      return out;
    },
    async inserir(t, row) {
      const { data, error } = await cliente().from(t).insert(row).select().single();
      falha(error); return data;
    },
    async atualizar(t, id, patch) {
      const { data, error } = await cliente().from(t).update(patch).eq("id", id).select().single();
      falha(error); return data;
    },
    async excluir(t, id) {
      const { error } = await cliente().from(t).delete().eq("id", id);
      falha(error);
    },
  };

  const motor = remoto ? nuvem : local;

  window.DB = {
    remoto,
    TABELAS,
    listar: (t) => motor.listar(t),
    inserir: (t, r) => motor.inserir(t, r),
    atualizar: (t, id, p) => motor.atualizar(t, id, p),
    excluir: (t, id) => motor.excluir(t, id),

    async sessao() {
      if (!remoto) return null;
      const { data } = await cliente().auth.getSession();
      return data.session;
    },
    async entrar(email, senha) {
      const { error } = await cliente().auth.signInWithPassword({ email, password: senha });
      falha(error);
    },
    async sair() { if (remoto) await cliente().auth.signOut(); },

    async exportar() {
      const d = {};
      for (const t of TABELAS) d[t] = await motor.listar(t);
      return { app: "controle-pedidos-marcenaria", versao: 1, exportado_em: agora(), dados: d };
    },
    importarLocal(obj) {
      const d = obj && obj.dados;
      if (!d || !TABELAS.every((t) => Array.isArray(d[t]))) throw new Error("Arquivo de backup inválido.");
      gravarLocal(d);
    },
    restaurarExemplo() { gravarLocal(exemplo()); },
  };
})();
