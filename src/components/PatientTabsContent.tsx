import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  Appointment,
  Consultation,
  Patient,
  PatientAntecedents,
  PatientNote,
  PatientTab,
  StudyCategory,
  StudyDocument,
  UserAccount,
  formatDateES,
  isEditableToday,
} from '../types'
import { openStudyWithDefaultViewer } from '../utils/openStudy'
import { StatusPill } from './StatusPill'

const STUDY_CATEGORIES: StudyCategory[] = ['Laboratorio', 'Documento', 'Imágenes', 'Otro']
const MAX_STUDY_FILE_BYTES = 4 * 1024 * 1024
const MAX_JPEG_SOURCE_BYTES = 20 * 1024 * 1024
type StudyImagePreview = { dataUrl:string, size:number, width:number, height:number }

function readDataUrl(file:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('No se pudo leer el archivo.'))
    reader.onerror=()=>reject(Error('No se pudo leer el archivo.'))
    reader.readAsDataURL(file)
  })
}

function formatFileSize(size:number){
  return size<1024*1024?`${Math.max(1,Math.round(size/1024))} KB`:`${(size/(1024*1024)).toFixed(2)} MB`
}

const ANTECEDENT_FIELDS: Array<{ key: keyof PatientAntecedents; label: string; placeholder: string }> = [
  { key: 'familiares', label: 'Familiares', placeholder: 'Antecedentes hereditarios o familiares...' },
  { key: 'patologicos', label: 'Patológicos', placeholder: 'Enfermedades previas o crónicas...' },
  { key: 'quirurgicos', label: 'Quirúrgicos', placeholder: 'Cirugías o internaciones previas...' },
  { key: 'alergias', label: 'Alergias', placeholder: 'Alergias medicamentosas, alimentarias u otras...' },
  { key: 'otros', label: 'Otros', placeholder: 'Otros antecedentes relevantes...' },
]

interface Props {
  patient: Patient
  consultations: Consultation[]
  appointments: Appointment[]
  activeTab: PatientTab
  currentUser: UserAccount
  compact?: boolean
  readOnly?: boolean
  onOpenConsultation: (consultationId: string) => void
  onStartConsultation?: () => void
  onAddStudy: (doc: Omit<StudyDocument, 'id'>) => void
  onAddMedication: (med: { name: string; dose: string; frequency: string }) => void
  onUpdateAntecedents: (antecedents: PatientAntecedents) => void
  onAddNote: (note: { title: string; content: string; createdByName: string }) => void
  onUpdateNote: (noteId: string, patch: { title: string; content: string }) => void
  onDeleteNote: (noteId: string) => void
}

export function PatientTabsContent({
  patient,
  consultations,
  appointments,
  activeTab,
  currentUser,
  compact = false,
  readOnly = false,
  onOpenConsultation,
  onAddStudy,
  onAddMedication,
  onUpdateAntecedents,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}: Props) {
  // History (master-detail by year) state
  const sortedConsults = useMemo(
    () => [...consultations].sort((a, b) => b.date.localeCompare(a.date)),
    [consultations],
  )
  const years = useMemo(() => {
    const set = new Set<string>()
    sortedConsults.forEach((c) => set.add(c.date.slice(0, 4)))
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [sortedConsults])
  const [selectedYear, setSelectedYear] = useState<string>(years[0] || 'all')
  const [selectedConsultId, setSelectedConsultId] = useState<string>(sortedConsults[0]?.id || '')
  const [expandedCompactId, setExpandedCompactId] = useState<string | null>(null)

  useEffect(() => {
    if (selectedYear !== 'all' && !years.includes(selectedYear)) {
      setSelectedYear(years[0] || 'all')
    }
  }, [years, selectedYear])

  // Studies state
  const [showStudyForm, setShowStudyForm] = useState(false)
  const [studyTitle, setStudyTitle] = useState('')
  const [studyCategory, setStudyCategory] = useState<StudyCategory>('Laboratorio')
  const [studyDate, setStudyDate] = useState('29/12/2026')
  const [studySummary, setStudySummary] = useState('')
  const [studyFileName, setStudyFileName] = useState('')
  const [studyFileType, setStudyFileType] = useState('')
  const [studyFileSize, setStudyFileSize] = useState(0)
  const [studyFileDataUrl, setStudyFileDataUrl] = useState('')
  const [studyOriginalPreview, setStudyOriginalPreview] = useState<StudyImagePreview>()
  const [studyOptimizedPreview, setStudyOptimizedPreview] = useState<StudyImagePreview>()
  const [studyUsingOptimized, setStudyUsingOptimized] = useState(false)
  const [studyProcessing, setStudyProcessing] = useState(false)
  const [studyCompressionMessage, setStudyCompressionMessage] = useState('')
  const [studyError, setStudyError] = useState('')
  const [studyFeedback, setStudyFeedback] = useState('')
  const studyFileRequest=useRef(0)

  // Medications state
  const [showMedForm, setShowMedForm] = useState(false)
  const [medName, setMedName] = useState('')
  const [medDose, setMedDose] = useState('')
  const [medFreq, setMedFreq] = useState('')

  // Antecedents (5 exact fields)
  const [antecedentsDraft, setAntecedentsDraft] = useState<PatientAntecedents>(patient.antecedents)
  const [antecedentsSaved, setAntecedentsSaved] = useState(false)

  useEffect(() => {
    setAntecedentsDraft(patient.antecedents)
  }, [patient.id, patient.antecedents])

  // Notes (individual cards) state
  const [showNoteForm, setShowNoteForm] = useState(false)
  const [editingNote, setEditingNote] = useState<PatientNote | null>(null)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const request=++studyFileRequest.current
    setStudyFileName('')
    setStudyFileType('')
    setStudyFileSize(0)
    setStudyFileDataUrl('')
    setStudyOriginalPreview(undefined)
    setStudyOptimizedPreview(undefined)
    setStudyUsingOptimized(false)
    setStudyCompressionMessage('')
    setStudyError('')
    if (!file) {
      setStudyProcessing(false)
      return
    }
    if(!/\.(pdf|png|jpe?g|txt)$/i.test(file.name)){setStudyError('Elegí un PDF, PNG, JPG o TXT.');return}
    const fileType=file.type||(/\.(jpe?g)$/i.test(file.name)?'image/jpeg':/\.(png)$/i.test(file.name)?'image/png':'application/octet-stream')
    if (file.size > (fileType==='image/jpeg'?MAX_JPEG_SOURCE_BYTES:MAX_STUDY_FILE_BYTES)) {
      setStudyError(fileType==='image/jpeg'
        ?'El JPG supera los 20 MB permitidos para preparar la vista previa.'
        :'El archivo supera los 4 MB permitidos en esta versión local.')
      return
    }
    setStudyProcessing(true)
    setStudyFileName(file.name)
    setStudyFileSize(file.size)
    setStudyFileType(fileType)
    try{
      const originalDataUrl=await readDataUrl(file)
      if(request!==studyFileRequest.current)return
      setStudyFileDataUrl(file.size<=MAX_STUDY_FILE_BYTES?originalDataUrl:'')
      if(fileType==='image/jpeg'){
        const bitmap=await createImageBitmap(file)
        try{
          if(request!==studyFileRequest.current)return
          if(bitmap.width*bitmap.height>20_000_000)throw Error('La imagen supera los 20 megapíxeles permitidos para preparar una vista previa.')
          const canvas=document.createElement('canvas')
          canvas.width=bitmap.width
          canvas.height=bitmap.height
          const context=canvas.getContext('2d')
          if(!context)throw Error('No se pudo preparar la vista previa.')
          context.drawImage(bitmap,0,0)
          const optimizedBlob=await new Promise<Blob>((resolve,reject)=>{
            canvas.toBlob(result=>result?resolve(result):reject(Error('No se pudo comprimir la imagen.')),'image/jpeg',0.88)
          })
          if(request!==studyFileRequest.current)return
          const original={dataUrl:originalDataUrl,size:file.size,width:bitmap.width,height:bitmap.height}
          setStudyOriginalPreview(original)
          if(optimizedBlob.size<file.size&&optimizedBlob.size<=MAX_STUDY_FILE_BYTES){
            const optimizedDataUrl=await readDataUrl(optimizedBlob)
            if(request!==studyFileRequest.current)return
            setStudyOptimizedPreview({dataUrl:optimizedDataUrl,size:optimizedBlob.size,width:bitmap.width,height:bitmap.height})
            setStudyCompressionMessage('La versión optimizada conserva las dimensiones, pero puede modificar detalles finos y quitar metadatos del JPG. Revisá la comparación y elegí cuál subir.')
          }else if(optimizedBlob.size>MAX_STUDY_FILE_BYTES){
            setStudyCompressionMessage(`La versión optimizada todavía supera el límite de ${formatFileSize(MAX_STUDY_FILE_BYTES)}. No se puede adjuntar este archivo.`)
          }else{
            setStudyCompressionMessage('La compresión no redujo el tamaño. Podés subir el JPG original.')
          }
        }finally{
          bitmap.close()
        }
      }else if(fileType==='image/png'){
        const bitmap=await createImageBitmap(file)
        if(request===studyFileRequest.current)
          setStudyOriginalPreview({dataUrl:originalDataUrl,size:file.size,width:bitmap.width,height:bitmap.height})
        bitmap.close()
        setStudyCompressionMessage('Los PNG se conservan sin cambios para evitar alterar la imagen.')
      }
    }catch(error){
      if(request===studyFileRequest.current){
        setStudyCompressionMessage(`${error instanceof Error?error.message:'No se pudo optimizar el archivo.'} ${file.size<=MAX_STUDY_FILE_BYTES?'Podés elegir el original.':'No se pudo preparar una versión adjuntable.'}`)
        setStudyFileDataUrl(file.size<=MAX_STUDY_FILE_BYTES?await readDataUrl(file).catch(()=> ''):'')
      }
    }finally{
      if(request===studyFileRequest.current)setStudyProcessing(false)
    }
  }
  const chooseStudyOriginal=()=>{
    if(!studyOriginalPreview||studyOriginalPreview.size>MAX_STUDY_FILE_BYTES)return
    setStudyUsingOptimized(false)
    setStudyFileDataUrl(studyOriginalPreview.dataUrl)
  }
  const chooseStudyOptimized=()=>{
    if(!studyOptimizedPreview||studyOptimizedPreview.size>MAX_STUDY_FILE_BYTES)return
    setStudyUsingOptimized(true)
    setStudyFileDataUrl(studyOptimizedPreview.dataUrl)
  }

  const handleCreateStudy = () => {
    if (!studyTitle.trim()||studyProcessing||studyError||(studyFileName&&!studyFileDataUrl)) return
    onAddStudy({
      title: studyTitle.trim(),
      category: studyCategory,
      date: studyDate.trim() || '29/12/2026',
      summary: studySummary.trim() || 'Documento cargado en la ficha del paciente.',
      fileName: studyFileName || undefined,
      fileType: studyFileType || undefined,
      fileDataUrl: studyFileDataUrl || undefined,
      uploadedBy: currentUser.name,
    })
    setStudyTitle('')
    setStudySummary('')
    setStudyFileName('')
    setStudyFileType('')
    setStudyFileSize(0)
    setStudyFileDataUrl('')
    setStudyOriginalPreview(undefined)
    setStudyOptimizedPreview(undefined)
    setStudyUsingOptimized(false)
    setStudyCompressionMessage('')
    setStudyError('')
    setShowStudyForm(false)
  }

  const handleOpenStudy = async (s: StudyDocument) => {
    const result = await openStudyWithDefaultViewer(s)
    if (result === 'no-file') {
      setStudyFeedback(
        s.fileName
          ? `"${s.fileName}" es un archivo de ejemplo sin binario adjunto. Cargá un archivo real para abrirlo con el visor por defecto.`
          : 'Este estudio no tiene un archivo adjunto para abrir.',
      )
      window.setTimeout(() => setStudyFeedback(''), 4200)
    } else if (result === 'error') {
      setStudyFeedback('No se pudo abrir el archivo con el programa por defecto.')
      window.setTimeout(() => setStudyFeedback(''), 4200)
    }
  }

  const handleCreateMed = () => {
    if (!medName.trim()) return
    onAddMedication({
      name: medName.trim(),
      dose: medDose.trim() || 'Según indicación',
      frequency: medFreq.trim() || 'Diaria',
    })
    setMedName('')
    setMedDose('')
    setMedFreq('')
    setShowMedForm(false)
  }

  const handleSaveAntecedents = () => {
    onUpdateAntecedents(antecedentsDraft)
    setAntecedentsSaved(true)
    window.setTimeout(() => setAntecedentsSaved(false), 2200)
  }

  const openNewNote = () => {
    setEditingNote(null)
    setNoteTitle('')
    setNoteContent('')
    setShowNoteForm(true)
  }

  const openEditNote = (note: PatientNote) => {
    setEditingNote(note)
    setNoteTitle(note.title)
    setNoteContent(note.content)
    setShowNoteForm(true)
  }

  const handleSaveNote = () => {
    if (!noteContent.trim()) return
    if (editingNote) {
      onUpdateNote(editingNote.id, { title: noteTitle, content: noteContent })
    } else {
      onAddNote({
        title: noteTitle,
        content: noteContent,
        createdByName: currentUser.name,
      })
    }
    setShowNoteForm(false)
    setEditingNote(null)
    setNoteTitle('')
    setNoteContent('')
  }

  // ===================== HISTORIA CLÍNICA =====================
  if (activeTab === 'Historia clínica') {
    // Compact mode (side panel during shared consultation): ONLY date, click to expand text inline (read-only)
    if (compact) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sortedConsults.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
              Sin consultas anteriores registradas.
            </div>
          ) : (
            sortedConsults.map((c) => {
              const expanded = expandedCompactId === c.id
              return (
                <div key={c.id} className="coverage-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => setExpandedCompactId(expanded ? null : c.id)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                      {formatDateES(c.date)}
                    </span>
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                  {expanded && (
                    <div
                      style={{
                        padding: '0 12px 12px',
                        borderTop: '1px solid var(--outline-variant)',
                        paddingTop: 10,
                        fontSize: 13,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {(c.vitals.weight || c.vitals.height || c.vitals.bloodPressure) && (
                        <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                          {c.vitals.weight ? `Peso: ${c.vitals.weight}` : ''}
                          {c.vitals.height ? ` · Talla: ${c.vitals.height}` : ''}
                          {c.vitals.bloodPressure ? ` · PA: ${c.vitals.bloodPressure}` : ''}
                        </div>
                      )}
                      <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {c.evolution || 'Sin evolución registrada.'}
                      </p>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      )
    }

    // Full record mode: year selector + date list on left + detail pane on right (matching reference image)
    const filteredConsults =
      selectedYear === 'all'
        ? sortedConsults
        : sortedConsults.filter((c) => c.date.startsWith(selectedYear))

    const activeConsult =
      filteredConsults.find((c) => c.id === selectedConsultId) || filteredConsults[0]

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {sortedConsults.length === 0 ? (
          <div className="card card-pad" style={{ color: 'var(--on-surface-variant)' }}>
            Todavía no hay consultas registradas para este paciente.
          </div>
        ) : (
          <div className="history-layout">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                className="coverage-card"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                }}
              >
                <select
                  className="select"
                  style={{ width: 'auto', border: 'none', background: 'transparent', fontWeight: 700, padding: '2px 4px' }}
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                  <option value="all">Todos</option>
                </select>
                <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  {filteredConsults.length} consulta{filteredConsults.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="history-list">
                {filteredConsults.map((c) => {
                  const isActive = activeConsult?.id === c.id
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`history-date-btn ${isActive ? 'active' : ''}`}
                      onClick={() => setSelectedConsultId(c.id)}
                    >
                      <div>
                        <div className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                          {formatDateES(c.date)}
                        </div>
                        <div className="history-date-sub">
                          {c.status === 'open' ? 'Borrador abierto' : 'Asistencia · Asistió'}
                        </div>
                      </div>
                      <ChevronRight size={15} />
                    </button>
                  )
                })}
              </div>
            </div>

            {activeConsult && (
              <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ borderBottom: '1px solid var(--outline-variant)', paddingBottom: 10 }}>
                  <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                    {activeConsult.status === 'open' ? 'Consulta en curso' : 'Consulta anterior'}
                  </div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                    {formatDateES(activeConsult.date)}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                    {activeConsult.finalizedByName || activeConsult.updatedByName} · Actualizada {activeConsult.updatedAt}
                  </div>
                </div>

                {(activeConsult.vitals.bloodPressure ||
                  activeConsult.vitals.weight ||
                  activeConsult.vitals.height) && (
                  <div className="coverage-card" style={{ flexDirection: 'row', gap: 20, flexWrap: 'wrap' }}>
                    {activeConsult.vitals.bloodPressure && (
                      <div>
                        <div className="info-label">Presión arterial</div>
                        <div className="mono" style={{ fontWeight: 600 }}>{activeConsult.vitals.bloodPressure}</div>
                      </div>
                    )}
                    {activeConsult.vitals.weight && (
                      <div>
                        <div className="info-label">Peso</div>
                        <div className="mono" style={{ fontWeight: 600 }}>{activeConsult.vitals.weight}</div>
                      </div>
                    )}
                    {activeConsult.vitals.height && (
                      <div>
                        <div className="info-label">Talla</div>
                        <div className="mono" style={{ fontWeight: 600 }}>{activeConsult.vitals.height}</div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <h3 style={{ fontSize: 14, marginBottom: 6 }}>Evolución médica</h3>
                  <p style={{ fontSize: 14, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                    {activeConsult.evolution || 'Sin evolución registrada.'}
                  </p>
                </div>

                {!readOnly && isEditableToday(activeConsult.date) ? (
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => onOpenConsultation(activeConsult.id)}
                    >
                      <Pencil size={14} /> Editar evolución
                    </button>
                  </div>
                ) : !readOnly ? (
                  <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                    Esta evolución es de una fecha anterior y ya no puede modificarse. Si necesitás agregar una aclaración, cargala en la solapa <strong>Notas</strong>.
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // ===================== ANTECEDENTES (5 campos exactos) =====================
  if (activeTab === 'Antecedentes') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {ANTECEDENT_FIELDS.map(({ key, label, placeholder }) => (
          <div key={key} className={compact ? 'coverage-card' : 'card card-pad'}>
            <label className="field">
              <span className="field-label" style={{ fontSize: 13, color: 'var(--on-surface)' }}>
                {label}
              </span>
              {readOnly ? (
                <p style={{ fontSize: 13, color: antecedentsDraft[key] ? 'var(--on-surface)' : 'var(--on-surface-variant)', marginTop: 2 }}>
                  {antecedentsDraft[key] || 'Sin datos registrados.'}
                </p>
              ) : (
                <textarea
                  className="textarea"
                  rows={2}
                  value={antecedentsDraft[key]}
                  placeholder={placeholder}
                  onChange={(e) =>
                    setAntecedentsDraft((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                />
              )}
            </label>
          </div>
        ))}
        {!readOnly && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
            {antecedentsSaved && (
              <span className="pill pill-success">Antecedentes guardados</span>
            )}
            <button type="button" className="btn btn-primary" onClick={handleSaveAntecedents}>
              Guardar antecedentes
            </button>
          </div>
        )}
      </div>
    )
  }

  // ===================== ESTUDIOS =====================
  if (activeTab === 'Estudios') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
            {patient.studies.length} documento{patient.studies.length === 1 ? '' : 's'} en la ficha
          </span>
          {!readOnly && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowStudyForm((v) => !v)}
            >
              <Upload size={14} /> Cargar estudio
            </button>
          )}
        </div>

        {studyFeedback && (
          <div className="pill pill-warning" style={{ borderRadius: 8, padding: '8px 12px', whiteSpace: 'normal' }}>
            {studyFeedback}
          </div>
        )}

        {!readOnly && showStudyForm && (
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">Título del archivo</span>
                <input
                  className="input"
                  value={studyTitle}
                  onChange={(e) => setStudyTitle(e.target.value)}
                  placeholder="Ej. Ecografía abdominal"
                />
              </label>
              <label className="field">
                <span className="field-label">Categoría</span>
                <select
                  className="select"
                  value={studyCategory}
                  onChange={(e) => setStudyCategory(e.target.value as StudyCategory)}
                >
                  {STUDY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">Fecha</span>
                <input
                  className="input mono"
                  value={studyDate}
                  onChange={(e) => setStudyDate(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Archivo</span>
                <input
                  type="file"
                  className="input"
                  accept="image/jpeg,image/png,.pdf,.txt"
                  onChange={handleFileChange}
                />
              </label>
            </div>
            {studyProcessing&&<p className="study-image-status" role="status">Preparando archivo y vista previa…</p>}
            {studyFileName&&!studyProcessing&&(
              <div className="study-image-review">
                <p className="study-image-file"><strong>{studyFileName}</strong> · Original: {formatFileSize(studyFileSize)}</p>
                {studyCompressionMessage&&<p className="study-image-status" role="status">{studyCompressionMessage}</p>}
                {studyOriginalPreview&&(
                  <div className="study-image-choices">
                    <article className={`study-image-choice ${!studyUsingOptimized&&studyOriginalPreview.size<=MAX_STUDY_FILE_BYTES?'selected':''}`}>
                      <img src={studyOriginalPreview.dataUrl} alt="Vista previa del archivo original" />
                      <p><strong>Original</strong><span>{studyOriginalPreview.width} × {studyOriginalPreview.height} px · {formatFileSize(studyOriginalPreview.size)}</span></p>
                      <button type="button" className={!studyUsingOptimized&&studyOriginalPreview.size<=MAX_STUDY_FILE_BYTES?'btn btn-primary btn-sm':'btn btn-secondary btn-sm'} aria-pressed={!studyUsingOptimized&&studyOriginalPreview.size<=MAX_STUDY_FILE_BYTES} disabled={studyOriginalPreview.size>MAX_STUDY_FILE_BYTES} onClick={chooseStudyOriginal}>
                        {studyOriginalPreview.size>MAX_STUDY_FILE_BYTES?'Original supera 4 MB':!studyUsingOptimized?'Original seleccionado':'Usar original'}
                      </button>
                    </article>
                    {studyOptimizedPreview&&(
                      <article className={`study-image-choice ${studyUsingOptimized?'selected':''}`}>
                        <img src={studyOptimizedPreview.dataUrl} alt="Vista previa del archivo optimizado" />
                        <p><strong>Optimizada</strong><span>{studyOptimizedPreview.width} × {studyOptimizedPreview.height} px · {formatFileSize(studyOptimizedPreview.size)} · {Math.round((1-studyOptimizedPreview.size/studyOriginalPreview.size)*100)}% menos</span></p>
                        <button type="button" className={studyUsingOptimized?'btn btn-primary btn-sm':'btn btn-secondary btn-sm'} aria-pressed={studyUsingOptimized} disabled={studyOptimizedPreview.size>MAX_STUDY_FILE_BYTES} onClick={chooseStudyOptimized}>
                          {studyUsingOptimized?'Versión optimizada seleccionada':'Usar versión optimizada'}
                        </button>
                      </article>
                    )}
                  </div>
                )}
                {studyFileDataUrl&&studyFileType!=='image/jpeg'&&studyFileType!=='image/png'&&
                  <p className="study-image-status">Se subirá sin modificaciones: {formatFileSize(studyFileSize)}.</p>}
              </div>
            )}
            {studyError && (
              <div className="pill pill-error" style={{ borderRadius: 8, padding: '6px 10px' }}>
                {studyError}
              </div>
            )}
            <label className="field">
              <span className="field-label">Resumen o notas</span>
              <textarea
                className="textarea"
                rows={2}
                value={studySummary}
                onChange={(e) => setStudySummary(e.target.value)}
                placeholder="Breve descripción o resultados principales..."
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowStudyForm(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!studyTitle.trim() || studyProcessing || Boolean(studyError) || (Boolean(studyFileName)&&!studyFileDataUrl)}
                onClick={handleCreateStudy}
              >
                Guardar en ficha
              </button>
            </div>
          </div>
        )}

        {patient.studies.length === 0 ? (
          <div className="card card-pad" style={{ color: 'var(--on-surface-variant)' }}>
            Sin estudios cargados todavía.
          </div>
        ) : (
          patient.studies.map((s) => (
            <div key={s.id} className={compact ? 'coverage-card' : 'card card-pad'}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <FileText size={16} color="var(--primary)" />
                  <strong style={{ fontSize: compact ? 13 : 14 }}>{s.title}</strong>
                  <span className="pill pill-info">{s.category}</span>
                  {s.flagged && <span className="pill pill-error">Revisar</span>}
                </div>
                <span className="mono" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  {s.date}
                </span>
              </div>
              <p style={{ marginTop: 6, fontSize: 13, color: 'var(--on-surface-variant)' }}>
                {s.summary}
              </p>
              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  {s.fileName ? `Archivo: ${s.fileName} · ` : ''}Cargado por {s.uploadedBy}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleOpenStudy(s)}
                >
                  <ExternalLink size={13} /> Abrir en sistema
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    )
  }

  // ===================== MEDICACIÓN =====================
  if (activeTab === 'Medicación') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
            Medicación habitual registrada
          </span>
          {!readOnly && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowMedForm((v) => !v)}
            >
              <Plus size={14} /> Agregar medicación
            </button>
          )}
        </div>
        {!readOnly && showMedForm && (
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">Fármaco</span>
                <input
                  className="input"
                  value={medName}
                  onChange={(e) => setMedName(e.target.value)}
                  placeholder="Ej. Metformina"
                />
              </label>
              <label className="field">
                <span className="field-label">Dosis</span>
                <input
                  className="input"
                  value={medDose}
                  onChange={(e) => setMedDose(e.target.value)}
                  placeholder="Ej. 500 mg"
                />
              </label>
            </div>
            <label className="field">
              <span className="field-label">Frecuencia</span>
              <input
                className="input"
                value={medFreq}
                onChange={(e) => setMedFreq(e.target.value)}
                placeholder="Ej. Con el almuerzo"
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowMedForm(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleCreateMed}>
                Guardar
              </button>
            </div>
          </div>
        )}
        {patient.medications.length === 0 ? (
          <div className="card card-pad" style={{ color: 'var(--on-surface-variant)' }}>
            No registra medicación actual.
          </div>
        ) : (
          patient.medications.map((m) => (
            <div key={m.id} className={compact ? 'coverage-card' : 'card card-pad'}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>
                  {m.name} · {m.dose}
                </strong>
                <span className="pill pill-success">Activa</span>
              </div>
              <span style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
                {m.frequency} · Desde {m.since}
              </span>
            </div>
          ))
        )}
      </div>
    )
  }

  // ===================== TURNOS (solapa nueva de asistencia) =====================
  if (activeTab === 'Turnos') {
    const sortedAppts = [...appointments].sort(
      (a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
    )
    const attended = sortedAppts.filter((a) => a.status === 'Atendido').length
    const absent = sortedAppts.filter((a) => a.status === 'Ausente').length
    const pending = sortedAppts.length - attended - absent

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          <div className="stat-tile">
            <div className="stat-label">Total</div>
            <div className="stat-value" style={{ fontSize: 20 }}>{sortedAppts.length}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Asistió</div>
            <div className="stat-value" style={{ fontSize: 20, color: 'var(--success)' }}>{attended}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Faltó</div>
            <div className="stat-value" style={{ fontSize: 20, color: 'var(--error)' }}>{absent}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Pendientes</div>
            <div className="stat-value" style={{ fontSize: 20 }}>{pending}</div>
          </div>
        </div>

        {sortedAppts.length === 0 ? (
          <div className="card card-pad" style={{ color: 'var(--on-surface-variant)' }}>
            Este paciente todavía no tiene turnos asignados.
          </div>
        ) : (
          <div className="card table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th>Motivo</th>
                  <th>Asistencia</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {sortedAppts.map((a) => {
                  const attendance =
                    a.status === 'Atendido'
                      ? 'Asistió'
                      : a.status === 'Ausente'
                        ? 'Faltó'
                        : 'Pendiente'
                  return (
                    <tr key={a.id}>
                      <td className="mono">{formatDateES(a.date)}</td>
                      <td className="mono">{a.time}</td>
                      <td>{a.reason}</td>
                      <td>
                        <span
                          className={`pill ${
                            attendance === 'Asistió'
                              ? 'pill-success'
                              : attendance === 'Faltó'
                                ? 'pill-error'
                                : 'pill-neutral'
                          }`}
                        >
                          {attendance}
                        </span>
                      </td>
                      <td>
                        <StatusPill status={a.status} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    )
  }

  // ===================== NOTAS (fichas independientes) =====================
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
          {patient.notes.length} ficha{patient.notes.length === 1 ? '' : 's'} de nota
        </span>
        {!readOnly && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={openNewNote}>
            <Plus size={14} /> Nueva nota
          </button>
        )}
      </div>

      {!readOnly && showNoteForm && (
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="field">
            <span className="field-label">Título</span>
            <input
              className="input"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Ej. Observación administrativa, seguimiento..."
            />
          </label>
          <label className="field">
            <span className="field-label">Contenido *</span>
            <textarea
              className="textarea"
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Escribí el detalle de esta ficha de nota..."
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setShowNoteForm(false)
                setEditingNote(null)
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!noteContent.trim()}
              onClick={handleSaveNote}
            >
              {editingNote ? 'Guardar cambios' : 'Crear ficha'}
            </button>
          </div>
        </div>
      )}

      {patient.notes.length === 0 ? (
        <div className="card card-pad" style={{ color: 'var(--on-surface-variant)' }}>
          Todavía no hay notas cargadas para este paciente.
        </div>
      ) : (
        patient.notes.map((n) => (
          <div key={n.id} className={compact ? 'coverage-card' : 'card card-pad'}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <div>
                <strong style={{ fontSize: compact ? 13 : 14 }}>{n.title}</strong>
                <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                  {n.createdByName} · <span className="mono">{n.createdAt}</span>
                </div>
              </div>
              {!readOnly && (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 28, height: 28 }}
                    title="Editar nota"
                    onClick={() => openEditNote(n)}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ width: 28, height: 28, color: 'var(--error)' }}
                    title="Eliminar nota"
                    onClick={() => onDeleteNote(n.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>
            <p style={{ marginTop: 8, fontSize: 13, whiteSpace: 'pre-wrap' }}>{n.content}</p>
          </div>
        ))
      )}
    </div>
  )
}
