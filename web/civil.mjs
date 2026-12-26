function stamp(fmt,ms){
  const {year,month,day,hour,minute}=Object.fromEntries(fmt.formatToParts(ms).map(p=>[p.type,p.value]));
  return year+'-'+month+'-'+day+(hour?' '+hour+':'+minute:'');
}
export function dateAt(zone,ms=Date.now()){
  return stamp(new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}),ms);
}
export function civilDay(day,zone){
  const utc=Date.parse(day+'T00:00Z');
  if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==day||day<'1800-01-01'||day>'2200-12-31')throw Error('Choose a date between 1800 and 2200.');
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function first(key){
    let l=-1500,r=3000;
    while(l+1<r){
      const m=Math.floor((l+r)/2);
      if(stamp(fmt,utc+m*60000)<key)l=m;else r=m;
    }
    return utc+r*60000;
  }
  const start=first(day),end=first(new Date(utc+86400000).toISOString().slice(0,10));
  const length=(end-start)/60000;
  if(!length || length>1560 || length%30)throw Error('This local date is unavailable. Try an adjacent day.');
  return {day,start,length,minutes:length%60?30:60,noon:(first(day+' 12:00')-start)/60000};
}
