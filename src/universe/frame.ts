import {MakeRotation} from 'astronomy-engine'

// Equatorial J2000 to the ecliptic orientation shared by all systems.
export const tilt=84381.448*Math.PI/648000
const c=Math.cos(tilt),s=Math.sin(tilt)
export const ecliptic=MakeRotation([[1,0,0],[0,c,-s],[0,s,c]])
