import {inOrbit} from '../orbitAccess.ts'

// The private Wi-Fi preview serves only Saturn Run on a local interface.
export function canEnterRun(host:string,raw:string|null){
  return ['127.0.0.1','localhost','[::1]'].includes(host)||
    /^(10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.[\d.]+$/.test(host)||inOrbit(raw,'sol.saturn')
}
