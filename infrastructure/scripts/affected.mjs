import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
const apps=['gateway','identity','catalogue','inventory','worker','web']
const base=process.argv[2]
const paths=base?execFileSync('git',['diff','--name-only',base,'HEAD'],{encoding:'utf8'}).trim().split('\n'):[]
const shared=new Set(paths.filter(p=>p.startsWith('packages/')).map(p=>'@studio/'+p.split('/')[1]))
const all=!base||paths.some(p=>!p.match(/^(apps|packages|docs)\//)&&!p.endsWith('.md'))
const affected=apps.filter(name=>{
 const manifest=JSON.parse(readFileSync('apps/'+name+'/package.json'))
 return all||paths.some(p=>p.startsWith('apps/'+name+'/'))||Object.keys(manifest.dependencies).some(dep=>shared.has(dep))||(name==='worker'&&shared.has('@studio/contracts'))
})
console.log(affected.join(' '))
