// One click can make a new session before its composer exists. Only that session and owner can claim it.
export function makeHandoff(now=()=>Date.now()){
 let ticket;
 return {
  offer(session,person){ticket=session&&person?{session,person,expires:now()+30000}:undefined;},
  take(session,person){if(!ticket)return false;if(now()>=ticket.expires){ticket=undefined;return false;}
   if(ticket.session!==session||ticket.person!==person)return false;ticket=undefined;return true;},
  clear(){ticket=undefined;}
 };
}
