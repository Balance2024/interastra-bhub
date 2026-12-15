// Local, race-only output. Never replace the flight or Saturn Run preview.
import {build} from 'vite'
import {fileURLToPath} from 'node:url'
import {copyFile,mkdir} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
export const root=fileURLToPath(new URL('../../',import.meta.url))
export const base=resolve(root,'../artifacts/moon-rally')
export const outDir=resolve(base,'playable')
export async function compile(target=outDir){
  await build({root,configFile:false,publicDir:false,appType:'mpa',define:{__RALLY_PREVIEW__:'true'},
    build:{outDir:target,emptyOutDir:false,rolldownOptions:{input:{rally:resolve(root,'moon-rally/index.html')}}}})
  for(const asset of ['credits.txt','insignia.svg','maps/blue/overview.jpg','maps/clouds.jpg','maps/2k_earth_nightmap.jpg']){
    await mkdir(dirname(resolve(target,asset)),{recursive:true})
    await copyFile(resolve(root,'public',asset),resolve(target,asset))
  }
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url))await compile()
