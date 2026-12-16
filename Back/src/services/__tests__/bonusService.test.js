import { test } from "node:test"
import assert from "node:assert/strict"
import {
  BonusError,
  buscarBonusEquipe,
  buscarMeuBonus,
  proximoMesChave,
  validarNovoAdiantamento,
} from "../bonus/bonusService.js"

const AGORA = new Date(2026, 11, 9) // 09/12/2026

function adiantamento(extra = {}) {
  return {
    id: 1,
    skVendedor: 10,
    valor: 500,
    dataAdiantamento: "2026-12-05",
    mesDesconto: "2027-01",
    observacao: null,
    criadoPorNome: "Gerente",
    criadoEm: null,
    ...extra,
  }
}

test("meu bonus: 12 meses, meses futuros zerados, mes corrente parcial e adiantamento descontado", async () => {
  const metricas = new Map([
    ["2026-10", { pedidos: 120, clientes: 310, valor: 105000 }], // 100 + 450 + 450 = 1000
    ["2026-12", { pedidos: 60, clientes: 25, valor: 12000 }], // 100 + 100 + 100 = 300
  ])

  const resultado = await buscarMeuBonus(1, 10, {
    ano: 2026,
    agora: AGORA,
    buscarMetricas: async () => metricas,
    buscarConfigs: async () => new Map(), buscarAdiantamentos: async () => [adiantamento({ mesDesconto: "2026-12", valor: 500 }), adiantamento({ id: 2, mesDesconto: "2027-01", valor: 200 })],
  })

  assert.equal(resultado.meses.length, 12)
  const outubro = resultado.meses.find((m) => m.mes === "2026-10")
  assert.equal(outubro.status, "fechado")
  assert.equal(outubro.bonus.total, 1000)
  assert.equal(outubro.liquido, 1000)

  const dezembro = resultado.meses.find((m) => m.mes === "2026-12")
  assert.equal(dezembro.status, "parcial")
  assert.equal(dezembro.bonus.total, 300)
  assert.equal(dezembro.adiantamento, 500)
  assert.equal(dezembro.liquido, -200)
  assert.equal(dezembro.saldoDevedor, 200)

  assert.equal(resultado.meses[0].status, "fechado") // janeiro/2026 ja passou, mesmo sem vendas
  assert.equal(resultado.totais.bonusAno, 1300)
  assert.equal(resultado.totais.mesesComBonus, 2)
  assert.equal(resultado.totais.melhorMes, "2026-10")
  // adiantamento de janeiro/2027 ainda nao foi descontado: aparece em "a descontar" mesmo fora do ano
  assert.equal(resultado.aDescontar.total, 700)
  assert.equal(resultado.adiantamentos.length, 2)
})

test("meu bonus: ano passado nao tem mes parcial nem a descontar", async () => {
  const resultado = await buscarMeuBonus(1, 10, {
    ano: 2025,
    agora: AGORA,
    buscarMetricas: async () => new Map(),
    buscarConfigs: async () => new Map(), buscarAdiantamentos: async () => [],
  })
  assert.ok(resultado.meses.every((m) => m.status === "fechado"))
  assert.equal(resultado.totais.bonusAno, 0)
  assert.equal(resultado.aDescontar.total, 0)
})

test("meu bonus: exige vendedor vinculado e empresa", async () => {
  await assert.rejects(() => buscarMeuBonus(1, null, { agora: AGORA }), BonusError)
  await assert.rejects(() => buscarMeuBonus(null, 10, { agora: AGORA }), BonusError)
  await assert.rejects(() => buscarMeuBonus(1, 10, { ano: 1999, agora: AGORA, buscarMetricas: async () => new Map(), buscarConfigs: async () => new Map(), buscarAdiantamentos: async () => [] }), BonusError)
})

test("equipe: ordena por bonus, soma resumo e pendencias de adiantamento", async () => {
  const resultado = await buscarBonusEquipe(1, { applies: false }, {
    ano: 2026,
    mes: "2026-12",
    agora: AGORA,
    buscarMetricas: async () =>
      new Map([
        [10, new Map([["2026-12", { pedidos: 60, clientes: 25, valor: 12000 }]])], // 300
        [20, new Map([["2026-12", { pedidos: 900, clientes: 600, valor: 320000 }]])], // 450+750+1000 = 2200
      ]),
    buscarVendedores: async () => new Map([[10, "Ana"], [20, "Bruno"], [30, "Carla"]]),
    buscarConfigs: async () => new Map(), buscarAdiantamentos: async () => [adiantamento({ skVendedor: 10, mesDesconto: "2026-12", valor: 100 }), adiantamento({ id: 2, skVendedor: 30, mesDesconto: "2027-01", valor: 400 })],
  })

  assert.deepEqual(resultado.vendedores.map((v) => v.nome), ["Bruno", "Ana", "Carla"])
  assert.equal(resultado.resumo.totalBonus, 2200 + 300)
  assert.equal(resultado.resumo.totalAdiantamentos, 100)
  assert.equal(resultado.resumo.vendedoresComBonus, 2)
  assert.equal(resultado.resumo.vendedoresComAdiantamento, 1)
  assert.equal(resultado.vendedores.find((v) => v.nome === "Carla").adiantamentosPendentes, 400)
  assert.equal(resultado.adiantamentos.find((a) => a.skVendedor === 30).nomeVendedor, "Carla")
})

test("equipe: mes fora do ano e rejeitado", async () => {
  await assert.rejects(
    () => buscarBonusEquipe(1, {}, { ano: 2026, mes: "2025-12", agora: AGORA, buscarMetricas: async () => new Map(), buscarVendedores: async () => new Map(), buscarConfigs: async () => new Map(), buscarAdiantamentos: async () => [] }),
    BonusError
  )
})

test("novo adiantamento: mes de desconto padrao e o mes seguinte, inclusive virada de ano", () => {
  const dados = validarNovoAdiantamento({ skVendedor: 10, valor: "500.50", dataAdiantamento: "2026-12-05" }, AGORA)
  assert.equal(dados.mesDesconto, "2027-01")
  assert.equal(dados.valor, 500.5)
  assert.equal(proximoMesChave("2026-03"), "2026-04")
})

test("novo adiantamento: rejeita valor zero, vendedor ausente, data e mes mal formatados", () => {
  assert.throws(() => validarNovoAdiantamento({ skVendedor: 10, valor: 0 }, AGORA), BonusError)
  assert.throws(() => validarNovoAdiantamento({ valor: 100 }, AGORA), BonusError)
  assert.throws(() => validarNovoAdiantamento({ skVendedor: 10, valor: 100, dataAdiantamento: "05/12/2026" }, AGORA), BonusError)
  assert.throws(() => validarNovoAdiantamento({ skVendedor: 10, valor: 100, mesDesconto: "2026-13" }, AGORA), BonusError)
})
