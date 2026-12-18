const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const {execFile} = require('node:child_process')
const types = new Map(Object.entries({
  'index.html':'text/html','styles.css':'text/css','code.js':'text/javascript',
  'settings.json':'application/json','presets.json':'application/json'
}))
const server = http.createServer((req,res)=>{
  const name = req.url.split('?')[0].slice(1) || 'index.html'
  if (!types.has(name)) return res.writeHead(404).end()
  fs.readFile(path.join(__dirname,name),(err,data)=>{
    if(err) return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':types.get(name)+'; charset=utf-8','Cache-Control':'no-store'}).end(data)
  })
})
server.listen(Number(process.env.PORT || 8080),'127.0.0.1',()=>{
  const url = 'http://127.0.0.1:'+server.address().port
  console.log('ImageFramer running at '+url+'   •   Ctrl+C to stop')
  if(process.platform==='win32') execFile('cmd.exe',['/c','start','',url],()=>{})
})
