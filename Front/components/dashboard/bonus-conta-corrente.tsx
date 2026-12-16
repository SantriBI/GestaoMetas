"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Download, Loader2, Lock, LockOpen, Settings2, Trash2, Wallet } from "lucide-react"
import { toast } from "sonner"
import {
  cancelarLancamentoBonus,
  criarLancamentoBonus,
  fecharMesBonus,
  fetchContaCorrenteEquipe,
  fetchExtratoVendedor,
  formatarData,
  formatarReais,
  reabrirMesBonus,
  rotuloMes,
  salvarConfigBonus,
  urlExportarExtratoVendedor,
  type ConfigBonusVendedor,
  type ContaCorrenteEquipe,
  type ExtratoBonus,
} from "@/lib/bonus"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const CONFIG_PADRAO: ConfigBonusVendedor = { regime: "BONUS", usaPedidos: true, usaClientes: true, usaValor: true }

function hojeISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function mesesEncerrados() {
  const hoje = new Date()
  const ano = hoje.getFullYear()
  const lista: string[] = []
  for (let mes = 1; mes <= hoje.getMonth(); mes += 1) lista.push(`${ano}-${String(mes).padStart(2, "0")}`)
  return lista.reverse()
}

function descreverConfig(config: ConfigBonusVendedor) {
  if (config.regime === "COMISSAO") return "Comissão parametrizada"
  const ativos = [config.usaPedidos && "pedidos", config.usaClientes && "clientes", config.usaValor && "valor"].filter(Boolean)
  return ativos.length === 3 ? "Bônus · 3 indicadores" : `Bônus · ${ativos.join(" + ")}`
}

const campo = "rounded-lg border border-border bg-background px-3 py-2"

export function BonusContaCorrenteSection({ empresaAcesso, pronto }: { empresaAcesso: string | null; pronto: boolean }) {
  const [dados, setDados] = useState<ContaCorrenteEquipe | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [mesFechamento, setMesFechamento] = useState("")
  const [processando, setProcessando] = useState(false)
  const [extratoDe, setExtratoDe] = useState<{ sk: number; nome: string } | null>(null)
  const [configDe, setConfigDe] = useState<{ sk: number; nome: string } | null>(null)
  const meses = useMemo(() => mesesEncerrados(), [])

  const carregar = useCallback(async () => {
    try {
      setErro(null)
      setDados(await fetchContaCorrenteEquipe(empresaAcesso))
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível carregar a conta corrente.")
    }
  }, [empresaAcesso])

  useEffect(() => {
    if (pronto) void carregar()
  }, [pronto, carregar])

  useEffect(() => {
    if (!mesFechamento && meses.length) setMesFechamento(meses[0])
  }, [meses, mesFechamento])

  const fechadosNoMes = dados?.fechadosPorMes[mesFechamento] ?? 0
  const mesCompleto = !!dados && fechadosNoMes >= dados.totalVendedores && dados.totalVendedores > 0

  async function fechar() {
    setProcessando(true)
    try {
      const r = await fecharMesBonus(mesFechamento, empresaAcesso)
      toast.success(`${rotuloMes(mesFechamento)} fechado: ${r.fechados} vendedor(es), ${formatarReais(r.totalBonus)} em bônus.`)
      await carregar()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível fechar o mês.")
    } finally {
      setProcessando(false)
    }
  }

  async function reabrir() {
    if (!window.confirm(`Reabrir ${rotuloMes(mesFechamento)}? O bônus deste mês deixa de contar no saldo até ser fechado de novo.`)) return
    setProcessando(true)
    try {
      await reabrirMesBonus(mesFechamento, empresaAcesso)
      toast.success(`${rotuloMes(mesFechamento)} reaberto.`)
      await carregar()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível reabrir o mês.")
    } finally {
      setProcessando(false)
    }
  }

  if (erro) return <p className="text-sm text-destructive">{erro}</p>
  if (!dados) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando conta corrente...</div>

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Saldo a pagar (equipe)" valor={formatarReais(dados.totalAPagar)} />
        <Tile label="Saldo devedor (adiantou a mais)" valor={formatarReais(Math.abs(dados.totalDevedor))} alerta={dados.totalDevedor < 0} />
        <Tile label="Meses fechados" valor={String(dados.mesesFechados.length)} />
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-secondary/35 p-4">
        <label className="grid gap-1 text-sm text-foreground">
          Fechamento do mês
          <select value={mesFechamento} onChange={(e) => setMesFechamento(e.target.value)} className={campo}>
            {meses.map((mes) => <option key={mes} value={mes}>{rotuloMes(mes)}</option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void fechar()}
          disabled={processando || !mesFechamento || mesCompleto}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {processando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
          Fechar mês
        </button>
        <button
          type="button"
          onClick={() => void reabrir()}
          disabled={processando || fechadosNoMes === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm text-foreground hover:bg-secondary/50 disabled:opacity-50"
        >
          <LockOpen className="h-4 w-4" /> Reabrir
        </button>
        <p className="text-xs text-muted-foreground">
          {fechadosNoMes === 0 ? "Mês em aberto." : `${fechadosNoMes} de ${dados.totalVendedores} vendedores fechados.`} Fechar congela o bônus apurado e o lança como crédito na conta de cada vendedor.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Vendedor</th>
              <th className="px-3 py-2">Regime</th>
              <th className="px-3 py-2 text-right">Saldo</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {dados.vendedores.map((v) => {
              const config = dados.configs[String(v.skVendedor)] ?? CONFIG_PADRAO
              return (
                <tr key={v.skVendedor} className="border-t border-border">
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-foreground">{v.nome}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{descreverConfig(config)}</td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right font-semibold ${v.saldo < 0 ? "text-amber-500" : "text-foreground"}`}>{formatarReais(v.saldo)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button type="button" onClick={() => setExtratoDe({ sk: v.skVendedor, nome: v.nome })} className="mr-2 inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-secondary/50">
                      <Wallet className="h-3.5 w-3.5" /> Extrato
                    </button>
                    <button type="button" onClick={() => setConfigDe({ sk: v.skVendedor, nome: v.nome })} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-secondary/50">
                      <Settings2 className="h-3.5 w-3.5" /> Regime
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ExtratoDialog alvo={extratoDe} empresaAcesso={empresaAcesso} onClose={() => setExtratoDe(null)} onMudou={() => void carregar()} />
      <ConfigDialog
        alvo={configDe}
        empresaAcesso={empresaAcesso}
        atual={configDe ? dados.configs[String(configDe.sk)] ?? CONFIG_PADRAO : CONFIG_PADRAO}
        premiacaoHabilitada={dados.premiacaoHabilitada}
        onClose={() => setConfigDe(null)}
        onSalvo={() => { setConfigDe(null); void carregar() }}
      />
    </div>
  )
}

function Tile({ label, valor, alerta }: { label: string; valor: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/35 p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${alerta ? "text-amber-500" : "text-foreground"}`}>{valor}</p>
    </div>
  )
}

function ExtratoDialog({
  alvo,
  empresaAcesso,
  onClose,
  onMudou,
}: {
  alvo: { sk: number; nome: string } | null
  empresaAcesso: string | null
  onClose: () => void
  onMudou: () => void
}) {
  const [extrato, setExtrato] = useState<ExtratoBonus | null>(null)
  const [tipo, setTipo] = useState<"PAGAMENTO" | "AJUSTE">("PAGAMENTO")
  const [valor, setValor] = useState("")
  const [data, setData] = useState(hojeISO())
  const [descricao, setDescricao] = useState("")
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    if (!alvo) return
    try {
      setExtrato(await fetchExtratoVendedor(alvo.sk, empresaAcesso))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar o extrato.")
    }
  }, [alvo, empresaAcesso])

  useEffect(() => {
    setExtrato(null)
    setValor("")
    setDescricao("")
    setData(hojeISO())
    setTipo("PAGAMENTO")
    void carregar()
  }, [carregar])

  async function registrar() {
    if (!alvo) return
    const numero = Number(valor.replace(/\./g, "").replace(",", "."))
    if (!Number.isFinite(numero) || numero === 0) return toast.error("Informe um valor.")
    setSalvando(true)
    try {
      await criarLancamentoBonus({ skVendedor: alvo.sk, tipo, valor: numero, dataLancamento: data, descricao: descricao.trim() || undefined }, empresaAcesso)
      toast.success(tipo === "PAGAMENTO" ? "Pagamento registrado." : "Ajuste registrado.")
      setValor("")
      setDescricao("")
      await carregar()
      onMudou()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível registrar.")
    } finally {
      setSalvando(false)
    }
  }

  async function cancelar(id: number) {
    try {
      await cancelarLancamentoBonus(id, empresaAcesso)
      await carregar()
      onMudou()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível cancelar.")
    }
  }

  return (
    <Dialog open={alvo != null} onOpenChange={(aberto) => (!aberto ? onClose() : undefined)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Extrato — {alvo?.nome}</DialogTitle>
          <DialogDescription>Conta corrente do bônus: créditos dos meses fechados, adiantamentos, pagamentos e ajustes.</DialogDescription>
        </DialogHeader>

        {!extrato ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/35 p-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Saldo</p>
                <p className={`text-2xl font-semibold ${extrato.saldo < 0 ? "text-amber-500" : "text-foreground"}`}>{formatarReais(extrato.saldo)}</p>
                <p className="text-xs text-muted-foreground">{extrato.saldo > 0 ? "A pagar ao vendedor" : extrato.saldo < 0 ? "Vendedor devendo" : "Quitado"}</p>
              </div>
              {alvo ? (
                <a href={urlExportarExtratoVendedor(alvo.sk, empresaAcesso)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-secondary/50">
                  <Download className="h-4 w-4" /> Exportar Excel
                </a>
              ) : null}
            </div>

            {extrato.emApuracao.some((m) => m.bonus > 0) ? (
              <p className="text-xs text-muted-foreground">
                Em apuração (ainda não fechado, fora do saldo): {extrato.emApuracao.filter((m) => m.bonus > 0).map((m) => `${rotuloMes(m.competencia)} ${formatarReais(m.bonus)}${m.parcial ? " (parcial)" : ""}`).join(" · ")}
              </p>
            ) : null}

            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr><th className="px-3 py-2">Data</th><th className="px-3 py-2">Descrição</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2 text-right">Saldo</th><th /></tr>
                </thead>
                <tbody>
                  {extrato.linhas.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Sem movimentações. Feche um mês para lançar o bônus.</td></tr>
                  ) : extrato.linhas.map((l) => (
                    <tr key={l.chave} className="border-t border-border">
                      <td className="whitespace-nowrap px-3 py-2">{formatarData(l.data)}</td>
                      <td className="px-3 py-2">{l.descricao}</td>
                      <td className={`whitespace-nowrap px-3 py-2 text-right ${l.valor < 0 ? "text-amber-500" : "text-success"}`}>{formatarReais(l.valor)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{formatarReais(l.saldo)}</td>
                      <td className="px-2 py-2 text-right">
                        {l.cancelavel && l.id != null ? (
                          <button type="button" onClick={() => void cancelar(l.id as number)} aria-label="Cancelar lançamento" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 rounded-xl border border-border p-4">
              <p className="text-sm font-medium text-foreground">Registrar movimentação</p>
              <div className="grid grid-cols-3 gap-3">
                <label className="grid gap-1 text-xs text-muted-foreground">Tipo
                  <select value={tipo} onChange={(e) => setTipo(e.target.value as "PAGAMENTO" | "AJUSTE")} className={`${campo} text-sm text-foreground`}>
                    <option value="PAGAMENTO">Pagamento</option>
                    <option value="AJUSTE">Ajuste (+/−)</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">Valor (R$)
                  <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={tipo === "AJUSTE" ? "-50,00 ou 50,00" : "300,00"} className={`${campo} text-sm text-foreground`} />
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">Data
                  <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} className={`${campo} text-sm text-foreground`} />
                </label>
              </div>
              <label className="grid gap-1 text-xs text-muted-foreground">{tipo === "AJUSTE" ? "Motivo (obrigatório)" : "Observação (opcional)"}
                <input value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} className={`${campo} text-sm text-foreground`} />
              </label>
              <button type="button" onClick={() => void registrar()} disabled={salvando} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
                {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Registrar
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ConfigDialog({
  alvo,
  atual,
  empresaAcesso,
  premiacaoHabilitada,
  onClose,
  onSalvo,
}: {
  alvo: { sk: number; nome: string } | null
  atual: ConfigBonusVendedor
  empresaAcesso: string | null
  premiacaoHabilitada: boolean
  onClose: () => void
  onSalvo: () => void
}) {
  const [config, setConfig] = useState<ConfigBonusVendedor>(atual)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (alvo) setConfig(atual)
  }, [alvo, atual])

  async function salvar() {
    if (!alvo) return
    setSalvando(true)
    try {
      await salvarConfigBonus({ ...config, skVendedor: alvo.sk }, empresaAcesso)
      toast.success(`Regime de ${alvo.nome} atualizado.`)
      onSalvo()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.")
    } finally {
      setSalvando(false)
    }
  }

  const indicadores: Array<{ chave: "usaPedidos" | "usaClientes" | "usaValor"; rotulo: string }> = [
    { chave: "usaPedidos", rotulo: "Pedidos" },
    { chave: "usaClientes", rotulo: "Clientes atendidos" },
    { chave: "usaValor", rotulo: "Valor vendido" },
  ]

  return (
    <Dialog open={alvo != null} onOpenChange={(aberto) => (!aberto ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Regime de {alvo?.nome}</DialogTitle>
          <DialogDescription>A mudança vale para os meses ainda não fechados.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 text-sm text-foreground">
          <label className="flex items-center gap-2">
            <input type="radio" checked={config.regime === "BONUS"} onChange={() => setConfig({ ...config, regime: "BONUS" })} /> Bônus (dinâmica por degraus)
          </label>
          {config.regime === "BONUS" ? (
            <div className="ml-6 grid gap-2 rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Indicadores que contam para este vendedor:</p>
              {indicadores.map(({ chave, rotulo }) => (
                <label key={chave} className="flex items-center gap-2">
                  <input type="checkbox" checked={config[chave]} onChange={(e) => setConfig({ ...config, [chave]: e.target.checked })} /> {rotulo}
                </label>
              ))}
            </div>
          ) : null}
          {premiacaoHabilitada ? (
            <label className="flex items-center gap-2">
              <input type="radio" checked={config.regime === "COMISSAO"} onChange={() => setConfig({ ...config, regime: "COMISSAO" })} /> Comissão parametrizada
            </label>
          ) : null}
        </div>

        <DialogFooter>
          <button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm text-foreground hover:bg-secondary/50">Cancelar</button>
          <button
            type="button"
            onClick={() => void salvar()}
            disabled={salvando || (config.regime === "BONUS" && !config.usaPedidos && !config.usaClientes && !config.usaValor)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Salvar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
