import {writeFileSync,renameSync,mkdirSync} from 'node:fs'
const [service,mode,message='Scheduled maintenance. Try again later.',start,eta,reason='Local maintenance']=process.argv.slice(2)
if(!['gateway','identity','inventory','catalogue','worker'].includes(service)||!['off','readonly','offline'].includes(mode)||message.length>180)throw Error('Expected SERVICE off|readonly|offline [message] [start] [estimate] [reason]')
const dir='.local/maintenance'
mkdirSync(dir,{recursive:true})
const file=dir+'/'+service+'.json'
const config={service,version:Date.now(),mode,message,reason,startsAt:start?new Date(start).toISOString():new Date().toISOString(),estimatedRestoreAt:eta?new Date(eta).toISOString():undefined,affectedFeatures:[service],operator:process.env.USER??'operator'}
writeFileSync(file+'.tmp',JSON.stringify(config))
renameSync(file+'.tmp',file)
