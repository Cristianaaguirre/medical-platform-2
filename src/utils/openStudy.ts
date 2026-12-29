import {db} from '../cloud'
import { StudyDocument } from '../types'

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
  if(study.path){
    try{
      const {data,error}=await db.storage.from('gm12-studies').createSignedUrl(study.path,60)
      if(error||!data)return 'error'
      const response=await fetch(data.signedUrl)
      if(!response.ok)return 'error'
      const blob=await response.blob()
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

  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('open_study_native', {
        fileName: study.fileName || study.title,
        dataUrl: study.fileDataUrl,
      })
      return 'opened'
    } catch {
      return 'error'
    }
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
