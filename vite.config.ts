import {defineConfig} from 'vite'
import {resolve} from 'node:path'

export default defineConfig({
  appType:'mpa',
  build:{
    rolldownOptions:{input:{home:resolve('index.html'),creator:resolve('creator/index.html'),play:resolve('play/index.html'),privacy:resolve('privacy/index.html')}}
  }
})
