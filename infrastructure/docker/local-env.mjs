import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
const hex=()=>randomBytes(32).toString('hex')
writeFileSync('.env',readFileSync('.env.example','utf8')
.replaceAll('LOCAL_PASSWORD',hex())
.replace('SEPARATE_PASSWORD',hex())
.replace('REPLACE_WITH_32_BYTE_HEX',hex()),{flag:'wx',mode:0o600})
