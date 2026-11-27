'use strict';
/* Сборка релиза: src/*.js (ES-модули) -> один самодостаточный HTML.
   Импорты/экспорты вырезаются, модули склеиваются в фиксированном порядке
   в общий скоуп (function declarations поднимаются, циклы безопасны).
   three.js инлайнится из node_modules. */
const fs = require('fs');
const path = require('path');

const ORDER = [
  'state', 'audio', 'input', 'gfx', 'city', 'entities', 'physics', 'ai',
  'combat', 'player', 'wanted', 'heli', 'interact', 'shops', 'jobs', 'missions',
  'daynight', 'weather', 'hud', 'radar', 'ui', 'save', 'main',
];

function stripModuleSyntax(text) {
  return text
    .replace(/^import\s*\{[^}]*\}\s*from\s*'[^']*';\s*$/gm, '')
    .replace(/^import\s*\*\s*as\s+THREE\s*from\s*'[^']*';\s*$/gm, '')
    .replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
}

const threeMin = path.join(__dirname, '..', 'node_modules', 'three', 'build', 'three.min.js');
if (!fs.existsSync(threeMin)) {
  console.error('Не найден three.min.js — выполни `npm install`');
  process.exit(1);
}

const gameCode = ORDER.map((m) => {
  const file = path.join(__dirname, '..', 'src', m + '.js');
  return '// ==================== ' + m + '.js ====================\n' + stripModuleSyntax(fs.readFileSync(file, 'utf8')).trim();
}).join('\n\n');

const page = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
const out = path.join(__dirname, '..', 'dist', 'grand-auto-v.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page + '\n<script>\n' + fs.readFileSync(threeMin, 'utf8') + '\n' + gameCode + '\n</script>\n</body>\n</html>\n');
console.log('OK: ' + out + ' (' + (fs.statSync(out).size / 1024).toFixed(0) + ' KB)');
