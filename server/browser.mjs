// P2P 방식은 방장의 브라우저가 방을 연다. 서버와 같은 코드를 쓰도록 src/를 확장의 lib/room.js 하나로 묶는다: npm run pack
// extension/의 파일(util·ident·repo 따위)은 확장이 먼저 읽어 둔 것(전역)을 그대로 쓰고 다시 넣지 않는다.
import { build } from 'esbuild';
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const GLOBAL = { 'util.js': 'EtUtil', 'ident.js': 'EtIdent', 'repo.js': 'EtRepo', 'merge3.js': 'EtMerge', 'merge.js': 'ErcMerge' };

export async function bundle() {
  const r = await build({
    stdin: { contents: "import { Room, LIMITS } from './src/room.js';\nglobalThis.EtRoom = { Room, LIMITS };\n", resolveDir: HERE, sourcefile: 'entry.js' },
    bundle: true, format: 'iife', write: false, charset: 'utf8', target: 'chrome111', legalComments: 'none', absWorkingDir: HERE,
    plugins: [{
      name: 'globals',
      setup(b) {
        b.onResolve({ filter: /extension\/(src|lib)\/[\w-]+\.js$/ }, a => { const name = GLOBAL[path.basename(a.path)]; if (!name) throw new Error('전역 이름을 모르는 파일: ' + a.path); return { path: name, namespace: 'global' }; });
        b.onLoad({ filter: /.*/, namespace: 'global' }, a => ({ contents: `export default globalThis.${a.path};`, loader: 'js' }));
      },
    }],
  });
  return '// 만든 파일: server/src를 묶은 것(server/browser.mjs). 여기서 고치지 말고 npm run pack으로 다시 만든다\n' + r.outputFiles[0].text;
}

if (process.argv[1] === url.fileURLToPath(import.meta.url)) {
  const out = path.join(HERE, '../extension/lib/room.js'), text = await bundle();
  fs.writeFileSync(out, text);
  console.log(`P2P용 방 코드를 만들었어요: ${out} (${(text.length / 1024).toFixed(0)}KB)`);
}
