import test from "node:test"
import assert from "node:assert/strict"
import { normalizarItensMeta } from "../desafios/desafiosProgressService.js"

test("normalizarItensMeta remove vazios e duplicados e define tipo", () => {
  const itens = normalizarItensMeta({
    itens: [
      { tipo: "PRODUCT", id: "10", nome: "Tinta" },
      { tipo: "product", id: "10", nome: "Tinta (dup)" },
      { tipo: "BRAND", id: "7", nome: "Coral" },
      { tipo: "BRAND", id: "" },
      { id: 22 },
    ],
  })
  assert.deepEqual(itens.map((i) => `${i.tipo}:${i.id}`), ["PRODUCT:10", "BRAND:7", "PRODUCT:22"])
  assert.equal(itens[2].nome, "22")
})

test("normalizarItensMeta sem itens devolve lista vazia (meta legada)", () => {
  assert.deepEqual(normalizarItensMeta({ productId: "5" }), [])
  assert.deepEqual(normalizarItensMeta(undefined), [])
})
