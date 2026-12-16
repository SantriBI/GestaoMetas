import test from "node:test"
import assert from "node:assert/strict"
import { calcularBonusMes } from "../bonus/bonusRegras.js"
import { BonusError } from "../bonus/bonusService.js"
import {
  fecharMes,
  montarLinhasExtrato,
  reabrirMes,
  validarConfig,
  validarLancamento,
} from "../bonus/bonusExtratoService.js"

test("indicador desligado nao paga nem entra no maximo", () => {
  const todos = calcularBonusMes({ pedidos: 50, clientes: 20, valor: 10000 })
  assert.equal(todos.total, 300)
  const doisIndicadores = calcularBonusMes({ pedidos: 50, clientes: 20, valor: 10000 }, undefined, { pedidos: true, clientes: true, valor: false })
  assert.equal(doisIndicadores.total, 200)
  assert.equal(doisIndicadores.valor.ativo, false)
  assert.equal(doisIndicadores.totalMaximo, todos.totalMaximo - todos.valor.premioMaximo)
})

test("validarConfig: padrao, minimo de um indicador e comissao so com premiacao", () => {
  assert.deepEqual(validarConfig({ skVendedor: 5 }), { skVendedor: 5, regime: "BONUS", usaPedidos: true, usaClientes: true, usaValor: true })
  assert.throws(() => validarConfig({ skVendedor: 5, usaPedidos: false, usaClientes: false, usaValor: false }), BonusError)
  assert.throws(() => validarConfig({ skVendedor: 5, regime: "COMISSAO" }), BonusError)
  assert.equal(validarConfig({ skVendedor: 5, regime: "COMISSAO" }, { premiacaoHabilitada: true }).regime, "COMISSAO")
  assert.throws(() => validarConfig({ skVendedor: 0 }), BonusError)
})

test("validarLancamento: pagamento vira debito, ajuste exige motivo", () => {
  const agora = new Date(2026, 11, 16)
  assert.equal(validarLancamento({ skVendedor: 1, tipo: "PAGAMENTO", valor: 300 }, agora).valor, -300)
  assert.equal(validarLancamento({ skVendedor: 1, tipo: "PAGAMENTO", valor: -300 }, agora).valor, -300)
  assert.equal(validarLancamento({ skVendedor: 1, tipo: "AJUSTE", valor: 50, descricao: "Correção" }, agora).valor, 50)
  assert.throws(() => validarLancamento({ skVendedor: 1, tipo: "AJUSTE", valor: 50 }, agora), BonusError)
  assert.throws(() => validarLancamento({ skVendedor: 1, tipo: "PAGAMENTO", valor: 0 }, agora), BonusError)
  assert.throws(() => validarLancamento({ skVendedor: 1, tipo: "OUTRO", valor: 5 }, agora), BonusError)
})

test("montarLinhasExtrato calcula saldo corrido e ordena por data", () => {
  const { linhas, saldo } = montarLinhasExtrato({
    fechamentos: [{ competencia: "2026-10", valorBonus: 800 }, { competencia: "2026-11", valorBonus: 500 }],
    adiantamentos: [{ id: 1, dataAdiantamento: "2026-11-05", mesDesconto: "2026-12", valor: 500, observacao: null }],
    lancamentos: [{ id: 9, tipo: "PAGAMENTO", valor: -800, dataLancamento: "2026-11-10", descricao: null, origem: "MANUAL" }],
  })
  assert.deepEqual(linhas.map((l) => l.saldo), [800, 300, -500, 0])
  assert.deepEqual(linhas.map((l) => l.tipo), ["BONUS", "ADIANTAMENTO", "PAGAMENTO", "BONUS"])
  assert.equal(saldo, 0)
})

test("fecharMes recusa mes corrente/futuro e congela o bonus apurado", async () => {
  const agora = new Date(2026, 11, 16)
  await assert.rejects(() => fecharMes(1, "2026-12", { agora }), BonusError)

  const inserts = []
  const resultado = await fecharMes(1, "2026-11", {
    agora,
    query: async (_e, sql, params) => {
      inserts.push(params)
      return { affectedRows: params[1] === 2 ? 0 : 1 }
    },
    buscarMetricas: async () => new Map([[1, new Map([["2026-11", { pedidos: 50, clientes: 20, valor: 10000 }]])]]),
    buscarVendedores: async () => new Map([[1, "Ana"], [2, "Bia"]]),
    buscarConfigs: async () => new Map(),
  })
  assert.deepEqual(resultado, { competencia: "2026-11", fechados: 1, jaFechados: 1, totalBonus: 300 })
  assert.equal(inserts[0][2], 300)
  assert.equal(inserts[1][2], 0)
})

test("reabrirMes bloqueia quando ha pagamento depois do fechamento", async () => {
  await assert.rejects(
    () => reabrirMes(1, "2026-11", { vendedoresEscopo: new Set([1]), query: async () => [{ sk_vendedor: 1 }] }),
    (erro) => erro instanceof BonusError && erro.statusCode === 409
  )
  const calls = []
  const ok = await reabrirMes(1, "2026-11", {
    vendedoresEscopo: new Set([1, 2]),
    query: async (_e, sql) => {
      calls.push(sql)
      return sql.startsWith("DELETE") ? { affectedRows: 2 } : []
    },
  })
  assert.equal(ok.reabertos, 2)
})
