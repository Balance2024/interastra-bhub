import {defineConfig} from 'vite'
import {resolve} from 'node:path'
import {localFlights} from './verification/local.mjs'

export default defineConfig({
  appType:'mpa',
  define:{__RALLY_PREVIEW__:'false'},
  plugins:[localFlights],
  build:{
    rolldownOptions:{input:{home:resolve('index.html'),creator:resolve('creator/index.html'),play:resolve('play/index.html'),privacy:resolve('privacy/index.html'),saturnRun:resolve('saturn-run/index.html'),moonRally:resolve('moon-rally/index.html')}}
  }
})
