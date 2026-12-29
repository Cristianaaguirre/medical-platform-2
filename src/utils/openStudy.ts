import { StudyDocument } from '../types'
import {downloadStudyFile} from '../studyStorage'

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * Abre un estudio con el programa por defecto del sistema operativo cuando
 * la app corre dentro de Tauri. En el navegador web abre una nueva pestaña
 * o descarga el archivo adjunto.
 */
export async function openStudyWithDefaultViewer(
  study: StudyDocument,
): Promise<'opened' | 'no-file' | 'error'> {
  const fileName=study.fileName || study.title
  if(isTauriRuntime()){
    try{
      const {invoke}=await import('@tauri-apps/api/core')
      if(study.fileDataUrl){
        await invoke('open_study_native',{
          cacheKey:study.id,
          fileName,
          dataUrl:study.fileDataUrl,
        })
        return 'opened'
      }
      if(await invoke<boolean>('open_cached_study',{cacheKey:study.id,fileName}))
        return 'opened'
      if(!study.path)return 'no-file'
      const blob=await downloadStudyFile(study.path,study.storageProvider)
      const dataUrl=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result))
        reader.onerror=reject
        reader.readAsDataURL(blob)
      })
      await invoke('open_study_native',{cacheKey:study.id,fileName,dataUrl})
      return 'opened'
    }catch{return 'error'}
  }

  if(study.path){
    try{
      const blob=await downloadStudyFile(study.path,study.storageProvider)
      const fileDataUrl=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result))
        reader.onerror=reject
        reader.readAsDataURL(blob)
      })
      study={...study,fileDataUrl}
    }catch{return 'error'}
  }
  if (!study.fileDataUrl) {
    return 'no-file'
  }

  try {
    const [meta, base64] = study.fileDataUrl.split(',')
    const mimeMatch = meta.match(/data:(.*?);base64/)
    const mime = mimeMatch?.[1] || study.fileType || 'application/octet-stream'
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    const blob = new Blob([bytes], { type: mime })
    const url = URL.createObjectURL(blob)

    const win = window.open(url, '_blank', 'noopener,noreferrer')
    if (!win) {
      const a = document.createElement('a')
      a.href = url
      a.download = study.fileName || study.title
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    }

    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return 'opened'
  } catch {
    const a = document.createElement('a')
    a.href = study.fileDataUrl
    a.download = study.fileName || study.title
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    return 'opened'
  }
}
