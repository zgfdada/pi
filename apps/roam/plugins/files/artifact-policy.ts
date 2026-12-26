// Pure helpers: a visible file name is never a directory; only inert native media formats are rendered.
export function artifactName(path:string):string|undefined {
 if(!path||/[\\/]$/.test(path))return undefined;
 const name=path.split(/[\\/]/).at(-1);
 return name&&name!=='.'&&name!=='..'?name:undefined;
}
const media={image:new Set(['png','jpg','jpeg','gif','webp','avif','bmp','ico']),audio:new Set(['mp3','m4a','aac','wav','flac','ogg','oga','opus']),video:new Set(['mp4','m4v','mov','webm','ogv'])} as const;
export function artifactKind(name:string):keyof typeof media|undefined {
 const dot=name.lastIndexOf('.'); if(dot<=0)return undefined;
 const ext=name.slice(dot+1).toLowerCase();return (Object.keys(media) as (keyof typeof media)[]).find(k=>media[k].has(ext));
}
export function collisionName(name:string,suffix:string):string {
 const dot=name.lastIndexOf('.');const ext=dot>0?name.slice(dot):'';const base=dot>0?name.slice(0,dot):name;
 return base.slice(0,Math.max(1,255-ext.length-suffix.length-1))+'-'+suffix+ext;
}
export function scopeSegment(value:string):string|undefined {return /^[A-Za-z0-9_-]{1,128}$/.test(value)?value:undefined;}
export function explicitArtifactPath(value:string):string|undefined {
 // Only an absolute path with a file-like last component, not a quoted command or URL.
 if(value.length>4096||!(/^[A-Za-z]:[\\/]|^\/(?!\/)/.test(value))||/[\x00-\x1f"'`<>*?|;$]/.test(value)||!(/\.[\p{L}\p{N}]{1,14}$/u.test(value)))return undefined;
 return value;
}

// Elanor correctly disallows file: as browser navigation and would otherwise drop its
// target before AnswerLink can handle it. Keep local artifact destinations as an inert,
// private renderer marker, never an actual browser navigation or resource address.
const ARTIFACT_LINK_PREFIX = '/__pi_local_artifact__/';
function validArtifactPath(path:string):boolean {
 if(!path || path.length>4096 || path.trim()!==path || /[\x00-\x1f"'`<>*?|;$#]/.test(path))return false;
 if(/^[\\/]{2}/.test(path) || path.startsWith(ARTIFACT_LINK_PREFIX))return false;
 if(path.replace(/^[A-Za-z]:[\\/]/,'').includes(':'))return false;
 if(path.startsWith('~') && !/^~[\\/]/.test(path))return false;
 return /\.[\p{L}\p{N}]{1,14}$/u.test(path);
}
/** Local media paths, including a percent-encoded local file URL; never a remote URL or UNC share. */
export function localArtifactPath(raw:string):string|undefined {
 if(!raw || raw.length>16384 || /[\x00-\x1f]/.test(raw))return undefined;
 let path:string;
 try {
  if(/^file:\/\//i.test(raw)){
   const url=new URL(raw);
   if(url.protocol!=='file:' || (url.host && url.host!=='localhost') || url.username || url.password || url.search || url.hash)return undefined;
   path=decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:[\\/])/,'');
  }else{
   if(/^[A-Za-z][A-Za-z0-9+.-]*:/.test(raw) && !/^[A-Za-z]:[\\/]/.test(raw))return undefined;
   path=decodeURIComponent(raw);
   const name=artifactName(path);
   if(!name || !artifactKind(name))return undefined;
  }
 }catch{return undefined;}
 return validArtifactPath(path)?path:undefined;
}
export function artifactLinkMarker(raw:string):string|undefined {
 const path=localArtifactPath(raw);
 return path===undefined?undefined:ARTIFACT_LINK_PREFIX+encodeURIComponent(path);
}
/** Decode only the renderer marker, revalidate the path, and return no actual href. */
export function artifactLinkPath(href:string):string|undefined {
 if(!href.startsWith(ARTIFACT_LINK_PREFIX))return undefined;
 try {
  const path=decodeURIComponent(href.slice(ARTIFACT_LINK_PREFIX.length));
  return validArtifactPath(path)?path:undefined;
 }catch{return undefined;}
}
