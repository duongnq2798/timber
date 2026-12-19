import {readFileSync} from "node:fs"
import {join} from "node:path"
import {z} from "zod"
import {loadGlbTriangles,projectBounds,rasterizeSilhouette,type LoadedGlb,type PoseName} from "./project.js"

const storey=z.object({
 face:z.tuple([z.number(),z.number()]),
 windows:z.array(z.tuple([z.number(),z.number(),z.number(),z.number(),z.number()])).min(1)
})
const measurements=z.object({front:z.tuple([storey,storey]),side:z.tuple([storey,storey])})

// Only the near wall can define the aperture. A projected interior partition
// or the opposite elevation would otherwise occlude a legitimate opening.
function wall(glb:LoadedGlb,pose:PoseName) {
 const depth=pose==="front"?2:0
 const side=projectBounds(glb,pose==="front"?"side":"front")
 const indices:number[]=[]
 for(let t=0;t<glb.triangles.length;t+=3){
  const tri=glb.triangles.subarray(t,t+3)
  if(tri.every(i=>glb.positions[3*i+depth]>=side.maxU-.52))indices.push(...tri)
 }
 return {...glb,triangles:new Uint32Array(indices),triangleCount:indices.length/3}
}
export function measureApertures(glb:LoadedGlb,pose:PoseName) {
 const bounds=projectBounds(glb,pose)
 const {data,width,height}=rasterizeSilhouette(wall(glb,pose),pose,1028,bounds)
 const row=Math.round(height*.62)
 const spans=[]
 const clear=(x:number,y:number)=>!data[y*width+x]
 for(let x=3;x<width-3;x++){
  if(!clear(x,row))continue
  const start=x
  while(x<width-3&&clear(x,row))x++
  const span=x-start
  if(span<width*.04)continue
  const mid=Math.floor((x+start)/2)
  let apex=row
  while(apex>2&&clear(mid,apex-1))apex--
  const y=Math.min(row,apex+Math.round(span/4))
  let crown=0
  for(let u=start;u<x;u++)if(clear(u,y))crown++
  spans.push({width:span/(width-4),center:(mid-2)/(width-4),crown:crown/span})
 }
 return {size:bounds.maxU-bounds.minU,spans}
}
export function apertureGate(root:string,id:string){
 const base=join(root,"data/research",id)
 const spec=measurements.parse(JSON.parse(readFileSync(join(base,"apertures.json"),"utf8")))
 const traces=JSON.parse(readFileSync(join(base,"traces.json"),"utf8"))
 const parts=[1,2].map(i=>loadGlbTriangles(readFileSync(join(root,"public/models",id,"tier"+i+"Arcade.glb"))))
 const results:{key:string;actual:number;target:number;tolerance:number;ok:boolean}[]=[]
 const check=(key:string,actual:number,target:number,tolerance:number)=>results.push({key,actual,target,tolerance,ok:Math.abs(actual-target)<=tolerance})
 for(const pose of ["front","side"] as const){
  if(traces[pose].widthPx!==440)throw Error("Photo scale changed")
  const models=parts.map(p=>measureApertures(p,pose))
  const lengths=spec[pose].map(({face})=>face[1]-face[0])
  // Independent estimates on two oblique photographs. Allow five percentage
  // points for depth and corner placement, never the full 16-18 point discrepancy.
  check(pose+".upperToLower",models[1].size/models[0].size,lengths[1]/lengths[0],.05)
  spec[pose].forEach(({face,windows},i)=>{
   const key=pose+".level"+(i+1)
   const spans=models[i].spans
   if(windows.length!==(pose==="front"?3:2)||spans.length!==windows.length)throw Error("Unexpected aperture count: "+key+" "+spans.length)
   windows.forEach(([l,r,top,y,crown],j)=>{
    if(l<=face[0]||r>=face[1]||r<=l||y<=top||y>=traces[pose].heightPx||crown<=0||crown>r-l) throw Error("Invalid photo marks: "+key)
    const k=key+"."+(j+1)
    check(k+".width",spans[j].width,(r-l)/lengths[i],.018)
    check(k+".center",spans[j].center,((l+r)/2-face[0])/lengths[i],.033)
    check(k+".crown",spans[j].crown,crown/(r-l),.16)
   })
  })
 }
 return results
}
