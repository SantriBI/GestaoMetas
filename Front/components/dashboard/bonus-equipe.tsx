"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, Gift, Loader2, Plus, Trash2, Wallet } from "lucide-react"
import { toast } from "sonner"
import {
  BonusApiError,
  cancelarAdiantamentoBonus,
  criarAdiantamentoBonus,
  fetchBonusEquipe,
  formatarData,
  formatarReais,
  nomeMes,
  rotuloMes,
  type BonusEquipe,
  type BonusEquipeVendedor,
} from "@/lib/bonus"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface BonusEquipeSectionProps {
  empresaAcesso: string | null
  /** So busca quando a loja ja foi resolvida (evita chamada dupla na abertura do dashboard). */
  pronto: boolean
}

// Valor vendido sem centavos na tabela (R$ 105.320): economiza largura e evita quebra de linha.
function formatarReaisCompacto(valor: number) {
  return `R$ ${Math.round(valor).toLocaleString("pt-BR")}`
}

function proximoMes(chave: string) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`
}

function hojeISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function StatTile({ label, value, destaque }: { label: string; value: string; destaque?: "ok" | "alerta" }) {
  const cor = destaque === "ok" ? "text-success" : destaque === "alerta" ? "text-amber-500" : "text-foreground"
  return (
    <div className="rounded-xl border border-border bg-secondary/35 p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${cor}`}>{value}</p>
    </div>
  )
}

export function BonusEquipeSection({ empresaAcesso, pronto }: BonusEquipeSectionProps) {
  const anoAtual = new Date().getFullYear()
  const [ano, setAno] = useState(anoAtual)
  const [mes, setMes] = useState<string | null>(null)
  const [dados, setDados] = useState<BonusEquipe | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vendedorAdiantamento, setVendedorAdiantamento] = useState<BonusEquipeVendedor | null>(null)

  const carregar = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchBonusEquipe({ ano, mes, empresaAcesso })
      setDados(data)
      setError(null)
    } catch (err) {
      setDados(null)
      setError(
        err instanceof BonusApiError && err.status === 403
          ? "Voce nao tem permissao para ver o bonus da equipe."
          : err instanceof Error
            ? err.message
            : "Erro ao carregar o bonus da equipe."
      )
    } finally {
      setLoading(false)
    }
  }, [ano, mes, empresaAcesso])

  useEffect(() => {
    if (!pronto) return
    void carregar()
  }, [pronto, carregar])

  const resumo = dados?.resumo ?? null
  const vendedores = dados?.vendedores ?? []
  const mesesDoAno = useMemo(
    () => Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`),
    [ano]
  )
  const mesVisivel = mes ?? dados?.mesSelecionado ?? ""
  const adiantamentosPendentes = (dados?.adiantamentos ?? []).filter((a) => a.mesDesconto >= (dados?.mesAtual ?? ""))

  async function cancelar(id: number) {
    try {
      await cancelarAdiantamentoBonus(id, empresaAcesso)
      toast.success("Adiantamento cancelado.")
      void carregar()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Nao foi possivel cancelar o adiantamento.")
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-primary" />
          <h3 className="font-semibold text-foreground">Bônus da equipe</h3>
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={ano}
            onChange={(event) => {
              setAno(Number(event.target.value))
              setMes(null)
            }}
            aria-label="Ano"
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground"
          >
            {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            value={mesVisivel}
            onChange={(event) => setMes(event.target.value)}
            aria-label="Mês"
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm capitalize text-foreground"
          >
            {!mesVisivel ? <option value="">Mês</option> : null}
            {mesesDoAno.map((m) => (
              <option key={m} value={m} className="capitalize">
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button type="button" onClick={() => void carregar()} className="rounded-lg border border-destructive/40 px-3 py-1 text-xs font-medium">
            Tentar de novo
          </button>
        </div>
      ) : null}

      {resumo ? (
        <>
          {resumo.status === "parcial" ? (
            <p className="mb-3 text-xs text-muted-foreground">
              Mês em andamento: valores parciais, com vendas recebidas até ontem.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label={`Bônus em ${nomeMes(resumo.mes)}`} value={formatarReais(resumo.totalBonus)} destaque="ok" />
            <StatTile
              label="Adiantamentos a descontar no mês"
              value={formatarReais(resumo.totalAdiantamentos)}
              destaque={resumo.totalAdiantamentos > 0 ? "alerta" : undefined}
            />
            <StatTile label="Líquido a pagar" value={formatarReais(resumo.totalLiquido)} />
            <StatTile label="Vendedores com bônus" value={`${resumo.vendedoresComBonus} de ${resumo.totalVendedores}`} />
          </div>

          <p className="mt-3 text-xs text-muted-foreground">
            Acumulado de {dados?.ano}: {formatarReais(resumo.totalBonusAno)} em bônus · {formatarReais(resumo.totalAdiantamentosAno)} em adiantamentos.
          </p>

          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="bg-secondary/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-2.5 py-2 text-left font-medium">Vendedor</th>
                  <th className="px-2.5 py-2 text-right font-medium">Pedidos</th>
                  <th className="px-2.5 py-2 text-right font-medium">Clientes</th>
                  <th className="px-2.5 py-2 text-right font-medium">Valor vendido</th>
                  <th className="px-2.5 py-2 text-right font-medium">Bônus</th>
                  <th className="px-2.5 py-2 text-right font-medium">Adiantamento</th>
                  <th className="px-2.5 py-2 text-right font-medium">Líquido</th>
                  <th className="px-2.5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {vendedores.map((v) => (
                  <tr key={v.skVendedor} className="hover:bg-secondary/20">
                    <td className="px-2.5 py-2 font-medium text-foreground">
                      <span className="block max-w-[200px] truncate" title={v.nome}>
                        {v.nome}
                      </span>
                      {v.adiantamentosPendentes > 0 ? (
                        <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-500">
                          <Wallet className="h-3 w-3" />
                          {formatarReais(v.adiantamentosPendentes)} a descontar
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {v.mes.pedidos}
                      <NivelPontos nivel={v.mes.bonus.pedidos.nivel} total={v.mes.bonus.pedidos.totalNiveis} />
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {v.mes.clientes}
                      <NivelPontos nivel={v.mes.bonus.clientes.nivel} total={v.mes.bonus.clientes.totalNiveis} />
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {formatarReaisCompacto(v.mes.valor)}
                      <NivelPontos nivel={v.mes.bonus.valor.nivel} total={v.mes.bonus.valor.totalNiveis} />
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-foreground">{formatarReais(v.mes.bonus.total)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums text-amber-500">
                      {v.mes.adiantamento > 0 ? `− ${formatarReais(v.mes.adiantamento)}` : "—"}
                    </td>
                    <td className={`px-2.5 py-2 text-right font-semibold tabular-nums ${v.mes.liquido < 0 ? "text-destructive" : "text-success"}`}>
                      {formatarReais(v.mes.liquido)}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setVendedorAdiantamento(v)}
                        title="Registrar adiantamento"
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/50"
                      >
                        <Plus className="h-3 w-3" />
                        Adiantar
                      </button>
                    </td>
                  </tr>
                ))}
                {vendedores.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                      Nenhum vendedor encontrado para as suas lojas.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          {adiantamentosPendentes.length > 0 ? (
            <div className="mt-5">
              <h4 className="mb-2 text-sm font-semibold text-foreground">Adiantamentos a descontar</h4>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {adiantamentosPendentes.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {a.nomeVendedor} · {formatarReais(a.valor)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Pedido em {formatarData(a.dataAdiantamento)} · desconta em <span className="capitalize">{rotuloMes(a.mesDesconto)}</span>
                        {a.observacao ? ` · ${a.observacao}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void cancelar(a.id)}
                      aria-label="Cancelar adiantamento"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Cancelar
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}

      <AdiantamentoDialog
        vendedor={vendedorAdiantamento}
        mesReferencia={dados?.mesAtual ?? ""}
        empresaAcesso={empresaAcesso}
        onClose={() => setVendedorAdiantamento(null)}
        onSalvo={() => {
          setVendedorAdiantamento(null)
          void carregar()
        }}
      />
    </div>
  )
}

function NivelPontos({ nivel, total }: { nivel: number; total: number }) {
  return (
    <span className="ml-1.5 inline-flex gap-0.5 align-middle" title={`Nível ${nivel} de ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < nivel ? "bg-primary" : "bg-border"}`} />
      ))}
    </span>
  )
}

function AdiantamentoDialog({
  vendedor,
  mesReferencia,
  empresaAcesso,
  onClose,
  onSalvo,
}: {
  vendedor: BonusEquipeVendedor | null
  mesReferencia: string
  empresaAcesso: string | null
  onClose: () => void
  onSalvo: () => void
}) {
  const [valor, setValor] = useState("")
  const [data, setData] = useState(hojeISO())
  const [mesDesconto, setMesDesconto] = useState("")
  const [observacao, setObservacao] = useState("")
  const [salvando, setSalvando] = useState(false)

  // Padrao do negocio: adiantamento sai do bonus do mes seguinte a data do pedido.
  useEffect(() => {
    if (!vendedor) return
    setValor("")
    setObservacao("")
    const hoje = hojeISO()
    setData(hoje)
    setMesDesconto(proximoMes(hoje.slice(0, 7)))
  }, [vendedor])

  async function salvar() {
    if (!vendedor) return
    const valorNumerico = Number(valor.replace(/\./g, "").replace(",", "."))
    if (!Number.isFinite(valorNumerico) || valorNumerico <= 0) {
      toast.error("Informe um valor maior que zero.")
      return
    }

    setSalvando(true)
    try {
      await criarAdiantamentoBonus(
        { skVendedor: vendedor.skVendedor, valor: valorNumerico, dataAdiantamento: data, mesDesconto, observacao: observacao.trim() || undefined },
        empresaAcesso
      )
      toast.success(`Adiantamento de ${formatarReais(valorNumerico)} registrado para ${vendedor.nome}.`)
      onSalvo()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Nao foi possivel registrar o adiantamento.")
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={vendedor != null} onOpenChange={(aberto) => (!aberto ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar adiantamento</DialogTitle>
          <DialogDescription>
            {vendedor?.nome} — o valor aparece para o vendedor e é descontado do bônus do mês escolhido.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <label className="grid gap-1 text-sm text-foreground">
            Valor (R$)
            <input
              inputMode="decimal"
              value={valor}
              onChange={(event) => setValor(event.target.value)}
              placeholder="500,00"
              className="rounded-lg border border-border bg-background px-3 py-2"
              autoFocus
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm text-foreground">
              Data do adiantamento
              <input
                type="date"
                value={data}
                max={hojeISO()}
                onChange={(event) => setData(event.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
            <label className="grid gap-1 text-sm text-foreground">
              Descontar no bônus de
              <input
                type="month"
                value={mesDesconto}
                min={mesReferencia || undefined}
                onChange={(event) => setMesDesconto(event.target.value)}
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
          </div>

          <label className="grid gap-1 text-sm text-foreground">
            Observação (opcional)
            <input
              value={observacao}
              maxLength={300}
              onChange={(event) => setObservacao(event.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
        </div>

        <DialogFooter>
          <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm text-foreground hover:bg-secondary/50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void salvar()}
            disabled={salvando}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Registrar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
