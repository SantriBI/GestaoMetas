"use client"

import { useState } from "react"
import { ChevronDown, LoaderCircle, PackageCheck, PackageX } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  fetchChallengeItemAnalysis,
  formatCurrencyBRL,
  type Challenge,
  type ChallengeItemAnalysis,
} from "@/lib/challenges"

export function challengeHasItems(challenge: Challenge) {
  return (challenge.metas ?? []).some((meta) => Array.isArray(meta.config?.itens) && (meta.config?.itens as unknown[]).length > 0)
}

export function ChallengeItemsAnalysis({ challenge }: { challenge: Challenge }) {
  const [data, setData] = useState<ChallengeItemAnalysis | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setData(await fetchChallengeItemAnalysis(challenge.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível analisar os itens.")
    } finally {
      setLoading(false)
    }
  }

  const meta = data?.metas?.[0] ?? null
  const isQuantidade = meta?.metricType === "QUANTIDADE"
  const formatar = (valor: number, quantidade: number) => (isQuantidade ? `${quantidade} un.` : formatCurrencyBRL(valor))
  const total = meta ? meta.itens.reduce((sum, item) => sum + (isQuantidade ? item.quantidade : item.valor), 0) : 0

  return (
    <div>
      {!data ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm leading-6 text-white/55">Veja o que cada produto vendeu no período e quais não saíram.</p>
          <Button
            onClick={() => void load()}
            disabled={loading}
            className="h-10 rounded-xl bg-[linear-gradient(135deg,#22d3ee,#60a5fa)] px-4 text-sm font-semibold text-black hover:opacity-95"
          >
            {loading ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <PackageCheck className="mr-2 h-4 w-4" />}
            Analisar itens
          </Button>
        </div>
      ) : null}

      {error ? <p className="mt-3 text-sm text-rose-200">{error}</p> : null}

      {meta ? (
        <div className="space-y-3">
          {meta.naoVendidos.length ? (
            <div className="flex items-start gap-3 rounded-[18px] border border-amber-400/25 bg-amber-400/[0.07] p-4">
              <PackageX className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div>
                <p className="text-sm font-semibold text-amber-100">
                  {meta.naoVendidos.length} {meta.naoVendidos.length === 1 ? "item ainda não vendeu" : "itens ainda não venderam"}
                </p>
                <p className="mt-1 text-xs leading-5 text-white/60">{meta.naoVendidos.join(" · ")}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-emerald-200">Todos os itens da campanha já tiveram venda.</p>
          )}

          <ul className="space-y-2">
            {meta.itens.map((item) => {
              const key = `${item.tipo}-${item.id}`
              const principal = isQuantidade ? item.quantidade : item.valor
              const share = total > 0 ? Math.round((principal / total) * 100) : 0
              const open = expanded === key
              return (
                <li key={key} className="rounded-[18px] border border-white/8 bg-black/20">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : key)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left"
                    disabled={!item.vendedores.length}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white">
                        <span className="mr-2 text-[10px] uppercase tracking-wider text-white/40">{item.tipo === "BRAND" ? "Marca" : "Produto"}</span>
                        {item.nome}
                      </p>
                      <div className="mt-2 h-1.5 rounded-full bg-white/10">
                        <div className="h-1.5 rounded-full bg-cyan-300/80" style={{ width: `${share}%` }} />
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-semibold ${principal > 0 ? "text-white" : "text-white/35"}`}>{formatar(item.valor, item.quantidade)}</p>
                      <p className="text-[11px] text-white/40">{principal > 0 ? `${share}% do total · ${item.vendedores.length} vend.` : "sem venda"}</p>
                    </div>
                    {item.vendedores.length ? <ChevronDown className={`h-4 w-4 text-white/40 transition-transform ${open ? "rotate-180" : ""}`} /> : <span className="w-4" />}
                  </button>
                  {open ? (
                    <ul className="space-y-1 border-t border-white/8 px-4 py-3">
                      {item.vendedores.map((vendedor) => (
                        <li key={String(vendedor.skVendedor)} className="flex items-center justify-between text-xs text-white/70">
                          <span className="truncate pr-3">{vendedor.nome}</span>
                          <span className="font-medium text-white">{formatar(vendedor.valor, vendedor.quantidade)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <p className="text-[11px] text-white/35">Marcas e produtos podem se sobrepor (um produto da marca escolhida aparece nos dois); o progresso da meta conta cada venda uma única vez.</p>
        </div>
      ) : null}
    </div>
  )
}
