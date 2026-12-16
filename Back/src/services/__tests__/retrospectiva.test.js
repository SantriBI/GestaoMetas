import test from "node:test"
import assert from "node:assert/strict"
import { diasUteisDoMes, montarRetrospectiva, resumirMes } from "../retrospectiva/retrospectivaRegras.js"
import { RetrospectivaError, buscarRetrospectiva, resolverMes } from "../retrospectiva/retrospectivaService.js"

const AGORA = new Date(2026, 11, 16)

function dias(mes, valores) {
  return valores.map((valor, i) => ({ dia: `${mes}-${String(i + 1).padStart(2, "0")}`, valor }))
}

test("resolverMes: padrao e o mes anterior; corrente e futuro sao recusados", () => {
  assert.equal(resolverMes(null, AGORA), "2026-11")
  assert.equal(resolverMes("2026-03", AGORA), "2026-03")
  assert.throws(() => resolverMes("2026-12", AGORA), RetrospectivaError)
  assert.throws(() => resolverMes("2027-01", AGORA), RetrospectivaError)
  assert.throws(() => resolverMes("novembro", AGORA), RetrospectivaError)
})

test("diasUteisDoMes conta seg-sab", () => {
  assert.equal(diasUteisDoMes("2026-11"), 25) // 30 dias, 5 domingos
})

test("resumirMes acha melhor dia e concentracao", () => {
  const r = resumirMes("2026-11", { pedidos: 4, clientes: 3, valor: 1000 }, dias("2026-11", [100, 600, 300]))
  assert.equal(r.melhorDia.dia, "2026-11-02")
  assert.equal(r.concentracaoMelhorDia, 60)
  assert.equal(r.ticketMedio, 250)
  assert.equal(r.diasComVenda, 3)
})

test("sem vendas nao ha retrospectiva", () => {
  const r = montarRetrospectiva({ mes: "2026-11", atual: resumirMes("2026-11", {}, []), anterior: null })
  assert.equal(r.temDados, false)
})

test("meta batida + crescimento + top 3 geram pontos positivos", () => {
  const atual = resumirMes("2026-11", { pedidos: 60, clientes: 30, valor: 60000 }, dias("2026-11", Array(22).fill(2700)))
  const anterior = resumirMes("2026-10", { pedidos: 40, clientes: 25, valor: 40000 }, dias("2026-10", Array(20).fill(2000)))
  const r = montarRetrospectiva({
    mes: "2026-11", atual, anterior,
    meta: { valor: 50000, herdada: false },
    ranking: { posicao: 2, total: 8, mediaTime: 30000, diferencaParaProximo: 1500 },
    bonus: { total: 500 },
  })
  const titulos = r.positivos.map((p) => p.titulo)
  assert.ok(titulos.includes("Meta batida!"))
  assert.ok(titulos.includes("Vendas em alta"))
  assert.ok(titulos.includes("Top 2 do time"))
  assert.ok(titulos.includes("Bônus conquistado"))
  assert.equal(r.meta.batida, true)
  assert.equal(r.selo.nome, "Mês de campeão")
  assert.equal(r.desafio.alvoValor, 66000)
})

test("meta nao batida mostra quanto faltou em pedidos e sinaliza queda", () => {
  const atual = resumirMes("2026-11", { pedidos: 10, clientes: 5, valor: 5000 }, dias("2026-11", [5000]))
  const anterior = resumirMes("2026-10", { pedidos: 20, clientes: 15, valor: 10000 }, dias("2026-10", [5000, 5000]))
  const r = montarRetrospectiva({ mes: "2026-11", atual, anterior, meta: { valor: 8000 }, ranking: { posicao: 7, total: 8, mediaTime: 9000, diferencaParaProximo: 800 } })
  assert.equal(r.meta.batida, false)
  assert.ok(r.atencao.some((a) => a.titulo === "Vendas em queda"))
  assert.ok(r.melhorar.some((m) => m.titulo === "Quanto faltou em pedidos" && m.texto.includes("6 pedido")))
  assert.ok(r.melhorar.some((m) => m.titulo === "Subir uma posição"))
})

test("buscarRetrospectiva monta a partir do Oracle e tolera falha de meta/ranking", async () => {
  const chamadas = []
  const query = async (_e, sql) => {
    chamadas.push(sql)
    if (sql.includes("'YYYY-MM') AS mes")) {
      return [
        { MES: "2026-11", PEDIDOS: 10, CLIENTES: 6, VALOR: 20000 },
        { MES: "2026-10", PEDIDOS: 8, CLIENTES: 5, VALOR: 15000 },
      ]
    }
    if (sql.includes("AS dia")) return [{ DIA: "2026-11-03", PEDIDOS: 2, CLIENTES: 2, VALOR: 8000 }, { DIA: "2026-10-05", PEDIDOS: 1, CLIENTES: 1, VALOR: 3000 }]
    throw new Error("falha simulada")
  }
  const r = await buscarRetrospectiva(1, 10, {
    agora: AGORA, query,
    resolverLoja: async () => ({ clause: "1 = 1", binds: {} }),
  })
  assert.equal(r.temDados, true)
  assert.equal(r.atual.valor, 20000)
  assert.equal(r.anterior.valor, 15000)
  assert.equal(r.meta, null)
  assert.equal(r.ranking, null)
  assert.equal(r.serieDiaria.length, 1)
  await assert.rejects(() => buscarRetrospectiva(1, 0, { agora: AGORA, query }), RetrospectivaError)
})
