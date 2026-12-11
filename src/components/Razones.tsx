import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Building2, FileSignature, Pencil, Plus, RefreshCw, Search, Star, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SearchSelect } from '@/components/SearchSelect'
import { Aviso, Section } from '@/components/Tablas'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls, labelCls } from '@/lib/ui'
import {
  clienteOptions, createRazon, cuerpoRazon, deleteRazon, formDe, formVacio, getRazones, getRazonesCliente, montosCfdi, setRazonOmision, TIPO_RAZON_LABEL, updateRazon,
  type Cliente, type FormRazon, type RazonSocial, type RazonesCliente, type ReporteRazones, type TipoRazon,
} from '@/lib/tarifas'
import type { Run } from '@/components/Pestanas'

const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left whitespace-nowrap'
const selectCls = cn(inputCls, 'w-full px-2 border')
const ESTADO_CLS = { lista: 'border-emerald-200 bg-emerald-50 text-emerald-800', incompleta: 'border-amber-200 bg-amber-50 text-amber-800', invalida: 'border-red-200 bg-red-50 text-red-700' }
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Razones sociales hijas: un mismo cliente (padre) puede facturar a varias razones sociales. El CFDI se
// expide a la hija y sigue ligado al cliente padre en Prebills, Books y los reportes.
export function RazonesTab({ org, run, saving, clientes }: {
  org: string; run: Run; saving: boolean; clientes: { rows: Cliente[]; loading: boolean; error: string; reload: () => void }
}) {
  const options = useMemo(() => clienteOptions(clientes.rows), [clientes.rows])
  const [rep, setRep] = useState<{ data: ReporteRazones | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const cargar = async () => {
    setRep(r => ({ ...r, loading: true, error: '' }))
    try { setRep({ data: await getRazones(org), loading: false, error: '' }) } catch (e) { setRep({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudieron cargar las razones sociales.' }) }
  }
  useEffect(() => { void cargar() }, [org]) // eslint-disable-line react-hooks/exhaustive-deps

  const [clienteId, setClienteId] = useState('')
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState<'activas' | 'inactivas' | 'todas'>('activas')
  const filas = useMemo(() => (rep.data?.razones ?? []).filter(r => !r.principal
    && (!clienteId || r.cliente_id === clienteId)
    && (estado === 'todas' || (estado === 'activas' ? r.activa : !r.activa))
    && (!texto.trim() || norm([r.nombre, r.rfc, r.cliente_nombre].join(' ')).includes(norm(texto.trim()))))
    .sort((a, b) => (a.cliente_nombre ?? '').localeCompare(b.cliente_nombre ?? '', 'es') || a.nombre.localeCompare(b.nombre, 'es')), [rep.data, clienteId, texto, estado])

  // Receptor por omisión del cliente elegido (padre o una hija).
  const [delCliente, setDelCliente] = useState<RazonesCliente | null>(null)
  const cargarCliente = async (id: string) => {
    if (!id) { setDelCliente(null); return }
    try { setDelCliente(await getRazonesCliente(org, id)) } catch { setDelCliente(null) }
  }
  useEffect(() => { void cargarCliente(clienteId) }, [org, clienteId]) // eslint-disable-line react-hooks/exhaustive-deps
  const omision = (id: number | null) => run(async () => {
    await setRazonOmision(org, clienteId, id)
    toast.success(id ? 'Los CFDI de este cliente irán por omisión a esa razón social.' : 'Los CFDI de este cliente irán por omisión al cliente padre.')
    await cargarCliente(clienteId)
  }, 'No se guardó el receptor por omisión')

  // ── Alta y edición ──
  const [dlg, setDlg] = useState<{ open: boolean; razon: RazonSocial | null; cliente: string; form: FormRazon; error: string; avisos: string[] }>({ open: false, razon: null, cliente: '', form: formVacio(), error: '', avisos: [] })
  const abrirNueva = () => setDlg({ open: true, razon: null, cliente: clienteId, form: formVacio(), error: '', avisos: [] })
  const abrirEditar = (r: RazonSocial) => setDlg({ open: true, razon: r, cliente: r.cliente_id, form: formDe(r), error: '', avisos: [] })
  const campo = (k: keyof FormRazon) => (v: string) => setDlg(d => ({ ...d, form: { ...d.form, [k]: v }, error: '' }))
  const guardar = () => run(async () => {
    let body
    try {
      if (!dlg.razon && !dlg.cliente) throw new Error('Elige el cliente padre.')
      body = cuerpoRazon(dlg.form, dlg.razon ?? undefined)
    } catch (e) { setDlg(d => ({ ...d, error: e instanceof Error ? e.message : 'Revisa los datos.' })); return }
    if (dlg.razon && !Object.keys(body).length) { setDlg(d => ({ ...d, open: false })); return }
    const r = dlg.razon?.id ? await updateRazon(org, dlg.razon.id, body) : await createRazon(org, dlg.cliente, body)
    setDlg(d => ({ ...d, open: false }))
    toast.success(dlg.razon ? 'Razón social guardada. Lo ya timbrado conserva los datos con que se timbró.' : 'Razón social agregada.')
    for (const a of r.avisos ?? []) toast.warning(a)
    await cargar(); if (clienteId) await cargarCliente(clienteId)
  }, dlg.razon ? 'No se guardó la razón social' : 'No se agregó la razón social')

  const activar = (r: RazonSocial, activa: boolean) => run(async () => {
    if (!r.id) return
    await updateRazon(org, r.id, { activa })
    toast.success(activa ? 'Razón social activada.' : 'Razón social desactivada: ya no se ofrece al timbrar.')
    await cargar(); if (clienteId) await cargarCliente(clienteId)
  }, 'No se guardó la razón social')
  const borrar = (r: RazonSocial) => run(async () => {
    if (!r.id) return
    const conCfdi = (r.cfdi?.total ?? 0) > 0
    if (!window.confirm(conCfdi ? `"${r.nombre}" tiene ${r.cfdi!.total} CFDI: no se borra, se desactiva (los CFDI conservan sus datos). ¿Continuar?` : `¿Borrar la razón social "${r.nombre}" (${r.rfc})?`)) return
    const res = await deleteRazon(org, r.id)
    toast.success(res.mensaje || (res.accion === 'borrada' ? 'Razón social borrada.' : 'Razón social desactivada.'))
    await cargar(); if (clienteId) await cargarCliente(clienteId)
  }, 'No se borró la razón social')

  const f = dlg.form
  const resumen = rep.data?.resumen
  return (
    <div className="space-y-4">
      <Section icon={FileSignature} title="Razones sociales hijas"
        subtitle="Otras razones sociales a las que se puede expedir el CFDI de un cliente. El CFDI va a nombre de la hija y la factura sigue siendo del cliente padre."
        actions={<div className="flex gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 border-slate-200" disabled={rep.loading} onClick={() => void cargar()}><RefreshCw className={cn('w-3.5 h-3.5', rep.loading && 'animate-spin')} />Actualizar</Button>
          <Button size="sm" className={cn('h-9 gap-1.5 border-0', gradientBtnCls)} disabled={saving} onClick={abrirNueva}><Plus className="w-4 h-4" />Agregar razón social</Button>
        </div>}>
        {resumen && <p className="text-xs text-slate-600 mb-3">{resumen.activas} activa(s) de {resumen.clientes} cliente(s) · {resumen.listas} lista(s) para timbrar{resumen.incompletas ? ` · ${resumen.incompletas} con datos incompletos` : ''}{resumen.inactivas ? ` · ${resumen.inactivas} inactiva(s)` : ''}</p>}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] items-end mb-3">
          <SearchSelect label="Cliente padre" icon={<Building2 className="w-4 h-4" />} options={options} value={clienteId} onChange={setClienteId} loading={clientes.loading}
            placeholder="Todos los clientes" searchPlaceholder="Buscar cliente…" emptyText="Sin coincidencias" onRefresh={clientes.reload} />
          <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Buscar</span>
            <div className="relative"><Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input className={cn(inputCls, 'pl-8 pr-8')} placeholder="Razón social o RFC" value={texto} onChange={e => setTexto(e.target.value)} />
              {texto && <button type="button" aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setTexto('')}><X className="w-4 h-4" /></button>}</div></label>
          <div role="radiogroup" aria-label="Estado" className="flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
            {(['activas', 'inactivas', 'todas'] as const).map(e => (
              <button key={e} type="button" role="radio" aria-checked={estado === e} onClick={() => setEstado(e)}
                className={cn('px-3 h-7 text-xs font-semibold rounded-md border capitalize', estado === e ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')}>{e}</button>
            ))}
          </div>
        </div>
        {clientes.error && <Aviso tone="error">{clientes.error}</Aviso>}
        {rep.error && <Aviso tone="error">{rep.error}</Aviso>}

        {delCliente && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 mb-3">
            <p className="text-xs font-semibold text-slate-700 mb-1.5">Receptor por omisión de {delCliente.cliente.nombre}</p>
            <div className="flex flex-wrap gap-2">
              {delCliente.razones.map(r => {
                const actual = r.principal ? delCliente.razon_social_omision_id == null : delCliente.razon_social_omision_id === r.id
                return (
                  <button key={r.id ?? 'padre'} type="button" disabled={saving || actual || (!r.principal && !r.activa)} onClick={() => void omision(r.principal ? null : r.id)}
                    className={cn('text-left rounded-lg border px-3 py-1.5 text-xs disabled:cursor-default', actual ? 'border-theme-from bg-white shadow-sm' : 'border-slate-200 bg-white hover:bg-theme-light')}>
                    <span className="flex items-center gap-1 font-semibold text-slate-800">{actual && <Star className="w-3 h-3 text-theme-text fill-current" />}{r.principal ? 'Cliente padre' : r.nombre}</span>
                    <span className="text-[10px] text-slate-500">{r.rfc || 'sin RFC'}{r.principal ? ' · datos de Books' : ''}</span>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">Al timbrar se puede elegir otra; esta es la que aparece de inicio.</p>
          </div>
        )}

        {rep.loading && !rep.data ? <p className="text-xs text-slate-500">Cargando…</p> : !filas.length ? (
          <p className="text-sm text-slate-500">{clienteId ? 'Este cliente no tiene razones sociales hijas.' : 'No hay razones sociales con estos filtros.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-xs">
              <thead><tr className="border-b border-slate-200"><th className={th}>Cliente padre</th><th className={th}>Razón social</th><th className={th}>RFC</th><th className={th}>Régimen · CP · uso</th><th className={th}>Estado</th><th className={th}>CFDI</th><th className={th}>Último uso</th><th className="w-28" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filas.map(r => (
                  <tr key={r.id} className={cn('align-top', !r.activa && 'text-slate-400')}>
                    <td className="py-2 pr-3">{r.cliente_nombre ?? r.cliente_id}</td>
                    <td className="py-2 pr-3 font-semibold text-slate-800">{r.nombre}{r.tipo && r.tipo !== 'nacional' && <span className="block text-[10px] font-normal text-slate-500">{TIPO_RAZON_LABEL[r.tipo]}{r.residencia_fiscal ? ` · ${r.residencia_fiscal}` : ''}</span>}{r.notas && <span className="block text-[10px] font-normal text-slate-500">{r.notas}</span>}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">{r.rfc}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.regimen_fiscal} · {r.cp} · {r.uso_cfdi_omision || '—'}</td>
                    <td className="py-2 pr-3">
                      {!r.activa ? <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 border border-slate-200 bg-slate-100 text-slate-600">Inactiva</span>
                        : r.validacion && <span className={cn('text-[10px] font-semibold rounded px-1.5 py-0.5 border', ESTADO_CLS[r.validacion.estado])}>{r.validacion.estado === 'lista' ? 'Lista' : r.validacion.estado === 'incompleta' ? 'Incompleta' : 'Inválida'}</span>}
                      {r.validacion && r.validacion.estado !== 'lista' && <span className="block text-[10px] text-slate-500 max-w-[220px]">{[...(r.validacion.faltan ?? []).map(x => `falta ${x}`), ...(r.validacion.bloqueantes ?? [])].join(' · ')}</span>}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.cfdi?.total ? <>{r.cfdi.vigentes} vigente(s) de {r.cfdi.total}<span className="block text-[10px] text-slate-500 tabular-nums">{montosCfdi(r)}</span></> : '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.ultimo_uso ? new Date(r.ultimo_uso).toLocaleDateString('es-MX') : '—'}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0" aria-label={`Editar ${r.nombre}`} disabled={saving} onClick={() => abrirEditar(r)}><Pencil className="w-3.5 h-3.5" /></Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" disabled={saving} onClick={() => void activar(r, !r.activa)}>{r.activa ? 'Desactivar' : 'Activar'}</Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-600" aria-label={`Borrar ${r.nombre}`} disabled={saving} onClick={() => void borrar(r)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Dialog open={dlg.open} onOpenChange={v => { if (!saving) setDlg(d => ({ ...d, open: v })) }}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{dlg.razon ? `Editar ${dlg.razon.nombre}` : 'Agregar razón social'}</DialogTitle>
            <DialogDescription>Datos de la constancia de situación fiscal. {dlg.razon ? 'Los CFDI ya timbrados conservan los datos con que se timbraron.' : 'Queda ligada al cliente padre: sus CFDI cuentan para ese cliente.'}</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); void guardar() }}>
            {!dlg.razon && <SearchSelect label="Cliente padre" icon={<Building2 className="w-4 h-4" />} options={options} value={dlg.cliente} onChange={v => setDlg(d => ({ ...d, cliente: v, error: '' }))} loading={clientes.loading}
              placeholder="Elige el cliente" searchPlaceholder="Buscar cliente…" emptyText="Sin coincidencias" allowClear={false} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Tipo</span>
                <select className={selectCls} value={f.tipo} onChange={e => campo('tipo')(e.target.value as TipoRazon)}>
                  {(Object.keys(TIPO_RAZON_LABEL) as TipoRazon[]).map(t => <option key={t} value={t}>{TIPO_RAZON_LABEL[t]}</option>)}
                </select></label>
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>RFC</span>
                <Input className={cn(inputCls, 'font-mono uppercase')} value={f.rfc} placeholder={f.tipo === 'extranjero' ? 'XEXX010101000' : f.tipo === 'publico_general' ? 'XAXX010101000' : ''} onChange={e => campo('rfc')(e.target.value)} /></label>
              <label className="block space-y-1 sm:col-span-2"><span className={cn(labelCls, 'block')}>Razón social (sin el régimen societario si así viene en la constancia)</span>
                <Input className={inputCls} value={f.nombre} onChange={e => campo('nombre')(e.target.value)} /></label>
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Régimen fiscal</span>
                <Input className={inputCls} inputMode="numeric" placeholder="601" value={f.regimen_fiscal} onChange={e => campo('regimen_fiscal')(e.target.value)} /></label>
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Código postal fiscal</span>
                <Input className={inputCls} inputMode="numeric" value={f.cp} onChange={e => campo('cp')(e.target.value)} /></label>
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Uso del CFDI por omisión</span>
                <Input className={cn(inputCls, 'uppercase')} placeholder="G03" value={f.uso_cfdi_omision} onChange={e => campo('uso_cfdi_omision')(e.target.value)} /></label>
              <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Correo para el CFDI (opcional)</span>
                <Input className={inputCls} type="email" value={f.email} onChange={e => campo('email')(e.target.value)} /></label>
              {f.tipo === 'extranjero' && <>
                <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Residencia fiscal</span>
                  <Input className={cn(inputCls, 'uppercase')} placeholder="USA" value={f.residencia_fiscal} onChange={e => campo('residencia_fiscal')(e.target.value)} /></label>
                <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Número de registro tributario</span>
                  <Input className={inputCls} value={f.num_reg_id_trib} onChange={e => campo('num_reg_id_trib')(e.target.value)} /></label>
              </>}
              <label className="block space-y-1 sm:col-span-2"><span className={cn(labelCls, 'block')}>Notas (opcional)</span>
                <Input className={inputCls} value={f.notas} onChange={e => campo('notas')(e.target.value)} /></label>
            </div>
            {dlg.error && <Aviso tone="error">{dlg.error}</Aviso>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" className="h-10 border-slate-200" disabled={saving} onClick={() => setDlg(d => ({ ...d, open: false }))}>Cancelar</Button>
              <Button type="submit" className={cn('h-10 border-0', gradientBtnCls)} disabled={saving}>{dlg.razon ? 'Guardar' : 'Agregar'}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
