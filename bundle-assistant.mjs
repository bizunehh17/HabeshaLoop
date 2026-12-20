// Keep the three-file Render deployment compatible with the modular sources.
import { readFileSync, writeFileSync } from 'node:fs'
const read = name => readFileSync(name,'utf8')
const marker = '/* Bundled listing assistant */'
const cloud = read('cloud.js')
const page = read('index.html')
const style = /<style id="hl-assistant-css">[\s\S]*?<\/style>/
if (!cloud.includes(marker)||!style.test(page)) throw Error('Assistant bundle markers missing')
writeFileSync('cloud.js', cloud.split(marker)[0]+marker+'\n'+read('assistant.js'))
writeFileSync('index.html',page.replace(style,()=>'<style id="hl-assistant-css">\n'+read('assistant.css')+'</style>'))
