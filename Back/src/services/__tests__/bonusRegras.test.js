import { test } from "node:test"
import assert from "node:assert/strict"
import { apurarMetrica, calcularBonusMes, descreverFaixas } from "../bonus/bonusRegras.js"

test("pedidos: abaixo de 50 nao premia; 50 e 300 pagam 100; 301 paga 200; 801+ paga 450", () => {
  assert.equal(apurarMetrica("pedidos", 49).premio, 0)
  assert.equal(apurarMetrica("pedidos", 50).premio, 100)
  assert.equal(apurarMetrica("pedidos", 300).premio, 100)
  assert.equal(apurarMetrica("pedidos", 301).premio, 200)
  assert.equal(apurarMetrica("pedidos", 600).premio, 200)
  assert.equal(apurarMetrica("pedidos", 601).premio, 300)
  assert.equal(apurarMetrica("pedidos", 800).premio, 300)
  assert.equal(apurarMetrica("pedidos", 801).premio, 450)
  assert.equal(apurarMetrica("pedidos", 5000).premio, 450)
})

test("clientes: 20 -> 100, 100 -> 100, 101 -> 200, 301 -> 450, 501+ -> 750", () => {
  assert.equal(apurarMetrica("clientes", 19).premio, 0)
  assert.equal(apurarMetrica("clientes", 20).premio, 100)
  assert.equal(apurarMetrica("clientes", 100).premio, 100)
  assert.equal(apurarMetrica("clientes", 101).premio, 200)
  assert.equal(apurarMetrica("clientes", 301).premio, 450)
  assert.equal(apurarMetrica("clientes", 400).premio, 450)
  assert.equal(apurarMetrica("clientes", 401).premio, 500)
  assert.equal(apurarMetrica("clientes", 501).premio, 750)
})

test("valor: faixas em reais, inclusive valores quebrados entre degraus", () => {
  assert.equal(apurarMetrica("valor", 9999.99).premio, 0)
  assert.equal(apurarMetrica("valor", 10000).premio, 100)
  assert.equal(apurarMetrica("valor", 49999.99).premio, 100)
  assert.equal(apurarMetrica("valor", 50000).premio, 200)
  assert.equal(apurarMetrica("valor", 99999.99).premio, 300)
  assert.equal(apurarMetrica("valor", 149999.99).premio, 450)
  assert.equal(apurarMetrica("valor", 199999.99).premio, 600)
  assert.equal(apurarMetrica("valor", 299999.99).premio, 750)
  assert.equal(apurarMetrica("valor", 300000).premio, 1000)
})

test("proximo degrau informa quanto falta e o ganho adicional; ultimo degrau nao tem proximo", () => {
  const meio = apurarMetrica("pedidos", 250)
  assert.equal(meio.nivel, 1)
  assert.deepEqual(meio.proximo, { nivel: 2, min: 301, premio: 200, falta: 51, ganhoAdicional: 100 })

  const antesDoPrimeiro = apurarMetrica("pedidos", 10)
  assert.equal(antesDoPrimeiro.nivel, 0)
  assert.equal(antesDoPrimeiro.proximo.falta, 40)
  assert.equal(antesDoPrimeiro.proximo.ganhoAdicional, 100)

  assert.equal(apurarMetrica("valor", 400000).proximo, null)
})

test("bonus do mes e a soma dos tres premios", () => {
  const bonus = calcularBonusMes({ pedidos: 120, clientes: 310, valor: 105000 })
  assert.equal(bonus.pedidos.premio, 100)
  assert.equal(bonus.clientes.premio, 450)
  assert.equal(bonus.valor.premio, 450)
  assert.equal(bonus.total, 1000)
  assert.equal(bonus.totalMaximo, 450 + 750 + 1000)
})

test("entradas invalidas viram zero e metrica desconhecida lanca erro", () => {
  assert.equal(calcularBonusMes({ pedidos: null, clientes: undefined, valor: "abc" }).total, 0)
  assert.throws(() => apurarMetrica("margem", 10))
})

test("descreverFaixas monta o intervalo de cada degrau", () => {
  const faixas = descreverFaixas()
  assert.deepEqual(faixas.pedidos[0], { nivel: 1, min: 50, max: 300, premio: 100 })
  assert.equal(faixas.pedidos[3].max, null)
  assert.equal(faixas.valor[0].max, 49999.99)
})
