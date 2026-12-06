// node build.js -> dist/index.html (one self-contained file)
const fs = require('fs');
let h = fs.readFileSync('app.html', 'utf8');
const snd = {}, art = {};
for (const f of fs.readdirSync('snd')) if (f.endsWith('.mp3')) snd[f.replace('.mp3', '')] = 'data:audio/mpeg;base64,' + fs.readFileSync('snd/' + f).toString('base64');
for (const f of fs.readdirSync('art')) { const ext = f.split('.').pop(); art[f.replace('.' + ext, '')] = 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync('art/' + f).toString('base64'); }
h = h.replace('/*GAME*/', () => fs.readFileSync('fort.js', 'utf8')).replace('/*SND*/{}', () => JSON.stringify(snd)).replace('/*ART*/{}', () => JSON.stringify(art));
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h);
for (const f of fs.readdirSync('pwa')) fs.copyFileSync('pwa/' + f, 'dist/' + f);
console.log('dist/index.html', Math.round(h.length / 1024) + ' KB');
