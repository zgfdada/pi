import { win32 } from 'node:path';
import { createHash } from 'node:crypto';
export const LOCAL_DEVICE_ID='__PI_LOCAL_DEVICE_ID__';
export const SPECIAL_SERVER_ID='__HERMES_SPECIAL_SERVER_ID__';
export const SCOPED_TOOLS=new Set(['generate_image','edit_image','text_to_speech','compose_video','create_narrated_video','transcribe_audio','embed','audio_chat','classify','moderate','analyze_audio']);
export function scopedDirectory(location:{machine:string;folder:string}|undefined,localId:string,home:string,scratch:string,conversation:string):string {
 if(!location||location.machine!==localId||!win32.isAbsolute(location.folder)||location.folder.startsWith('\\\\'))throw Error('Choose a local Windows working folder before using this generation tool.');
 const folder=win32.resolve(location.folder);
 if(folder.toLowerCase()===win32.resolve(home).toLowerCase()){
  const key=createHash('sha256').update(conversation).digest('hex').slice(0,24);
  return win32.join(scratch,'artifacts',key);
 }
 return folder;
}
