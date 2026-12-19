import {spawn} from 'node:child_process'
const apps=['identity','catalogue','inventory','gateway']
const children=apps.map(name=>spawn(process.execPath,['--env-file=.env.'+name,'apps/'+name+'/dist/apps/'+name+'/main.js'],{stdio:'inherit'}))
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{for(const child of children)child.kill()})
