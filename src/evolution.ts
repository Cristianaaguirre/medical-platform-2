import {diffChars} from 'diff'

type Edit = {from:number,to:number,text:string}

// Offsets are UTF-16 indices, as used by textarea.selectionStart.
function edits(base:string, text:string):Edit[]|undefined {
  const diff=diffChars(base,text,{timeout:35,maxEditLength:2048})
  if(!diff)return
  const result:Edit[]=[]
  let offset=0
  for(const part of diff){
    if(part.added||part.removed){
      let last=result[result.length-1]
      if(!last||last.to!==offset){
        last={from:offset,to:offset,text:''}
        result.push(last)
      }
      if(part.added)last.text+=part.value
      else last.to+=part.value.length
    }
    if(!part.added)offset+=part.value.length
  }
  return result
}

// Only combine disjoint changes relative to the same confirmed document.
// Identical operations are applied once. Ambiguous replacements require review.
export function mergeEvolution(base:string,local:string,remote:string):string|undefined {
  if(local===remote||remote===base)return local
  if(local===base)return remote
  const left=edits(base,local),right=edits(base,remote)
  if(!left||!right)return
  // Independent edits inside one token could silently invent a new number or word.
  const localEdits=new Set(left)
  const all=[...left,...right].sort((a,b)=>a.from-b.from)
  let result='',pos=0,previous:Edit|undefined
  for(const change of all){
    if(previous&&previous.from===change.from){
      if(previous.to===change.to&&previous.text===change.text)continue
      return
    }
    if(change.from<pos)return
    if(previous&&localEdits.has(previous)!==localEdits.has(change)&&
       !/\s/.test(base.slice(pos,change.from))&&
       !/\s$/.test(previous.text)&&!/^\s/.test(change.text))return
    result+=base.slice(pos,change.from)+change.text
    pos=change.to
    previous=change
  }
  return result+base.slice(pos)
}

export function moveSelection(old:string,next:string,start:number,end:number){
  const changes=edits(old,next)
  function move(index:number){
    let delta=0
    for(const {from,to,text} of changes??[]){
      if(index<from)break
      if(index<to)return from+delta+text.length
      delta+=text.length-(to-from)
    }
    return Math.min(next.length,index+delta)
  }
  return [move(start),move(end)] as const
}

// One replacement relative to the confirmed revision, independent of earlier packets.
export function compactText(base:string,value:string) {
  let start=0,end=0
  const limit=Math.min(base.length,value.length)
  while(start<limit&&base[start]===value[start])start++
  while(end<limit-start&&base[base.length-1-end]===value[value.length-1-end])end++
  if(start+end<32)return
  if(start&&/[\uD800-\uDBFF]/.test(base[start-1]))start--
  if(end&&/[\uDC00-\uDFFF]/.test(base[base.length-end]))end--
  return [start,end,value.slice(start,value.length-end)]
}

export function expandText(base:string,delta:unknown){
  if(!Array.isArray(delta)||delta.length!==3)return
  const [start,end,text]=delta
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<0||
     start+end>base.length||typeof text!=='string'||text.length>64000)return
  return base.slice(0,start)+text+base.slice(base.length-end)
}
