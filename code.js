'use strict'
const $ = selector => document.querySelector(selector)
const canvas = $('canvas'), ctx = canvas.getContext('2d')
const preset = $('#preset'), preview = $('#preview'), statusLine = $('#status')
const corners = $('#corners'), cornerRadius = $('#cornerRadius'), cornerValue = $('#cornerValue')
let config, presets, files = [], generation = 0, urls = []
async function json(name) {
  const response = await fetch(name+'.json',{cache:'no-store'})
  if (!response.ok) throw Error('Missing '+name+'.json')
  return response.json()
}
async function start() {
  [config,presets] = await Promise.all([json('settings'),json('presets')])
  const {canvas:c,image:i,placement:p,frame:f} = config
  if (![c.width,c.height,i.maxWidth,i.maxHeight,f.thicknessPerColor,f.cornerRadius].every(n=>Number.isInteger(n)&&n>0)
    || !Number.isInteger(f.padding) || f.padding<0
    || typeof f.roundedCorners!=='boolean'
    || ![p.centerX,p.centerY].every(n=>Number.isFinite(n)&&n>=0&&n<=1)
    || !['high','medium','low'].includes(i.smoothingQuality)) throw Error('Check settings.json')
  if (!Array.isArray(presets)||!presets.length||!presets.every(item=>item.name && Array.isArray(item.colors)
    && item.colors.length && item.colors.every(color=>/^#([a-f0-9]{3}|[a-f0-9]{6})$/i.test(color))))
    throw Error('Check names and hex colors in presets.json')
  canvas.width=c.width
  canvas.height=c.height
  corners.value=f.roundedCorners?'rounded':'square'
  cornerRadius.max=Math.max(1,Math.floor(Math.min(i.maxWidth,i.maxHeight)/2))
  cornerRadius.value=Math.min(f.cornerRadius,Number(cornerRadius.max))
  updateCornerControls()
  $('#size').textContent=c.width+' × '+c.height+' · PNG'
  presets.forEach(({name},index)=>preset.add(new Option(name,index)))
  $('#pick').onclick=()=>$('#folder').click()
  $('#browse').onclick=()=>$('#files').click()
  for (const input of [$('#files'),$('#folder')]) input.onchange=()=>{
    const all = Array.from(input.files)
    input.value=''
    if(!all.length) return
    files=all.filter(file=>/\.(jpe?g|png)$/i.test(file.name))
    $('#count').textContent=files.length+' selected · '+(all.length-files.length)+' skipped'
    preview.replaceChildren(...files.map((file,n)=>new Option(file.webkitRelativePath||file.name,n)))
    preview.hidden=!files.length
    $('#create').disabled=!files.length
    refresh()
  }
  preset.onchange=preview.onchange=refresh
  corners.onchange=()=>{updateCornerControls();refresh()}
  cornerRadius.oninput=()=>{cornerValue.value=cornerRadius.value+' px';refresh()}
  $('#create').onclick=batch
  $('fieldset').disabled=false
  statusLine.textContent='Ready for images'
  refresh()
}
function updateCornerControls(){
  const rounded=corners.value==='rounded'
  $('#roundness').hidden=!rounded
  cornerRadius.disabled=!rounded
  cornerValue.value=cornerRadius.value+' px'
}
function roundedRectPath(x,y,w,h,r){
  const radius=Math.min(Math.max(0,r),w/2,h/2)
  ctx.beginPath()
  ctx.moveTo(x+radius,y)
  ctx.lineTo(x+w-radius,y)
  ctx.arcTo(x+w,y,x+w,y+radius,radius)
  ctx.lineTo(x+w,y+h-radius)
  ctx.arcTo(x+w,y+h,x+w-radius,y+h,radius)
  ctx.lineTo(x+radius,y+h)
  ctx.arcTo(x,y+h,x,y+h-radius,radius)
  ctx.lineTo(x,y+radius)
  ctx.arcTo(x,y,x+radius,y,radius)
  ctx.closePath()
}
function refresh(){
  const id=++generation
  $('#palette').replaceChildren(...presets[preset.value].colors.map(color=>{
    const swatch=document.createElement('span')
    swatch.style.background=color
    swatch.title=color
    return swatch
  }))
  ctx.clearRect(0,0,canvas.width,canvas.height)
  $('#info').textContent=files.length?'Loading preview…':'Select images to preview the frame.'
  if(files.length) render(files[preview.value],id).catch(e=>{
    if(id===generation) $('#info').textContent=e.message
  })
}
async function render(file,id){
  const bitmap=await createImageBitmap(file)
  try {
    if(id!==generation) return
    const {image,frame,placement}=config
    const scale=Math.min(image.maxWidth/bitmap.width,image.maxHeight/bitmap.height)
    const w=Math.max(1,Math.round(bitmap.width*scale))
    const h=Math.max(1,Math.round(bitmap.height*scale))
    const x=Math.round(canvas.width*placement.centerX-w/2)
    const y=Math.round(canvas.height*placement.centerY-h/2)
    const colors=presets[preset.value].colors
    const t=frame.thicknessPerColor
    const margin=frame.padding+t*colors.length
    ctx.clearRect(0,0,canvas.width,canvas.height)
    if(Math.min(x,y,canvas.width-x-w,canvas.height-y-h)<margin)
      throw Error('Frame exceeds canvas. Reduce thickness or image limits.')
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality=image.smoothingQuality
    const rounded=corners.value==='rounded'
    const radius=rounded?Math.min(Number(cornerRadius.value),w/2,h/2):0
    if(rounded){
      ctx.save()
      try {
        roundedRectPath(x,y,w,h,radius)
        ctx.clip()
        ctx.drawImage(bitmap,x,y,w,h)
      } finally {ctx.restore()}
    } else ctx.drawImage(bitmap,x,y,w,h)
    // Position each stroke exactly outside the previous ring, even at odd widths.
    ctx.lineWidth=t
    colors.forEach((color,n)=>{
      const d=frame.padding+(n+0.5)*t
      ctx.strokeStyle=color
      if(rounded){
        roundedRectPath(x-d,y-d,w+2*d,h+2*d,radius+d)
        ctx.stroke()
      } else ctx.strokeRect(x-d,y-d,w+2*d,h+2*d)
    })
    $('#info').textContent=file.name+' · '+bitmap.width+' × '+bitmap.height+' → '+w+' × '+h+' px'
  } finally {bitmap.close()}
}
async function batch(){
  const id=++generation
  $('fieldset').disabled=preview.disabled=true
  urls.forEach(url=>URL.revokeObjectURL(url))
  urls=[]
  $('#results').replaceChildren()
  const used=new Set()
  try {
    for(const [n,file] of files.entries()){
      preview.selectedIndex=n
      statusLine.textContent='Framing '+(n+1)+' of '+files.length
      const row=document.createElement('div')
      $('#results').append(row)
      try {
        await render(file,id)
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        if(!blob) throw Error('PNG export failed')
        const base=file.name.replace(/\.[^.]+$/,'')+'-framed'
        let name=base+'.png', suffix=2
        while(used.has(name.toLowerCase())) name=base+'-'+(suffix++)+'.png'
        used.add(name.toLowerCase())
        const link=document.createElement('a')
        link.download=name
        link.href=URL.createObjectURL(blob)
        urls.push(link.href)
        link.textContent='Download PNG'
        row.append(link,name)
        link.click()
        await new Promise(resolve=>setTimeout(resolve,220))
      } catch(e) {
        ctx.clearRect(0,0,canvas.width,canvas.height)
        row.textContent=$('#info').textContent=file.name+' — '+e.message
      }
    }
    statusLine.textContent=urls.length+' PNGs created · '+(files.length-urls.length)+' failed'
  } finally { $('fieldset').disabled=preview.disabled=false }
}
start().catch(e=>statusLine.textContent='Start the local server and check configuration. '+e.message)
