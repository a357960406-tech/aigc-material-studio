'use client';
import {useEffect, useRef, useState, type DragEvent, type ClipboardEvent} from 'react';
import {Plus, UploadCloud} from 'lucide-react';

export const imageTypes = ['image/jpeg','image/png','image/webp'];
type Props = {compact?:boolean; video:boolean; file:File|null; onFile:(f:File)=>void; error:(s:string)=>void};
export function MediaInput({compact=false,video,file,onFile,error}:Props) {
  const input=useRef<HTMLInputElement>(null);
  const [over,setOver]=useState(false);
  const [preview,setPreview]=useState('');
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  useEffect(()=>{
    if(!file) {setPreview('');return;}
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  function accept(candidate?:File) {
    if(!candidate) return;
    const valid=video ? ['video/mp4','video/webm'].includes(candidate.type) : imageTypes.includes(candidate.type);
    if (!valid || candidate.size>3*1024*1024) {error('请选择 3 MB 以内的'+(video?' MP4 或 WebM 视频。':' JPG、PNG 或 WebP 图片。'));return;}
    onFile(candidate);
  }
  async function receive(event: DragEvent<HTMLDivElement>|ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();setOver(false);
    const data='dataTransfer' in event ? event.dataTransfer : event.clipboardData;
    const candidate=data.files[0] || Array.from(data.items).find(i=>i.kind==='file')?.getAsFile();
    if(candidate) {accept(candidate);return;}
    const source=data.getData('text/uri-list').split('\n').find(s=>s && !s.startsWith('#')) || new DOMParser().parseFromString(data.getData('text/html'),'text/html').querySelector('img')?.getAttribute('src') || data.getData('text/plain');
    if(video || !source || !/^(https?:\/\/|data:image\/)/i.test(source)) {error('请复制图片本身，或拖入本地文件。');return;}
    try {
      const response=await fetch(source.trim(),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
      if(!response.ok) throw Error();
      const blob=await response.blob();
      if(active.current) accept(new File([blob],'导入图片.'+blob.type.split('/')[1],{type:blob.type}));
    } catch {if(active.current) error('来源网站限制了图片读取，请复制图片本身，或保存后拖入。');}
  }
  return <div className={'media-drop '+(over?'over':'')} tabIndex={0} aria-label="素材导入区" onPaste={receive} onDrop={receive} onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)}>
    {compact ? <button className="attach-button" aria-label={file?'更换素材':'添加素材'} title={file?.name || '添加素材'} onClick={()=>input.current?.click()}>
      {preview ? (video?<video muted src={preview}/>:<img alt="" src={preview}/>) : <Plus size={22}/>}
    </button> : <>
      {preview ? (video?<video controls src={preview}/>:<img alt="已选商品图" src={preview}/>) : <UploadCloud size={30}/>}
      <button type="button" onClick={()=>input.current?.click()}>{file?'更换素材':'选择本地文件'}</button>
      <small>{file?.name || (video?'也可将视频拖到这里':'也可拖入图片，或点此区域后按 ⌘V / Ctrl+V 粘贴')}</small>
    </>}
    <input hidden ref={input} type="file" accept={video?'video/mp4,video/webm':imageTypes.join(',')} onChange={e=>{accept(e.target.files?.[0]);e.target.value='';}}/>
  </div>;
}
