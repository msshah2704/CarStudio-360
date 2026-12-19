import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {parseEnv} from 'node:util'
import pg from 'pg'
const env=parseEnv(readFileSync('.env','utf8'))
const url=new URL(env.DATABASE_URL)
if(url.hostname!=='127.0.0.1'||url.username!=='studio')throw Error('Local only')
const db=new pg.Client({connectionString:env.DATABASE_URL})
const key=()=>randomBytes(32).toString('hex')
const config=(name,defaults)=>{
 const path='.env.'+name
 if(!existsSync(path))writeFileSync(path,Object.entries(defaults).map(([k,v])=>k+'='+v).join('\n')+'\n',{mode:0o600,flag:'wx'})
 return parseEnv(readFileSync(path,'utf8'))
}
mkdirSync('.local/maintenance',{recursive:true})
const gateway=config('gateway',{WEB_ORIGIN:env.WEB_ORIGIN,IDENTITY_KEY:key(),CATALOGUE_KEY:key(),INVENTORY_KEY:key()})
await db.connect()
try{
 for(const name of ['identity','catalogue','inventory','worker']){
 const role='studio_'+name
 url.username=role;url.password=key()
 const file=config(name,{SERVICE_DB:url.href,...(name==='worker'?{REDIS_URL:env.REDIS_URL}:{SERVICE_KEY:gateway[name.toUpperCase()+'_KEY']}),...(name==='identity'?{WEB_ORIGIN:env.WEB_ORIGIN,MFA_KEY:env.MFA_KEY}:{})})
 const password=new URL(file.SERVICE_DB).password
 if(!/^[a-f0-9]{64}$/.test(password))throw Error('Invalid local password')
 await db.query('ALTER ROLE '+role+" PASSWORD '"+password+"'")
 }
}finally{await db.end()}
for(const name of ['identity','inventory','catalogue','worker','gateway']){
 const source=readFileSync('.env.'+name,'utf8')
 writeFileSync('.env.'+name+'.docker',source.replace('127.0.0.1:55432','postgres:5432').replace('127.0.0.1:56379','redis:6379'),{mode:0o600})
}
