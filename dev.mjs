import { spawn } from 'node:child_process';
const backend=spawn(process.execPath,['server.mjs'],{cwd:process.cwd(),stdio:['ignore','pipe','pipe'],windowsHide:true});
let frontend, started=false;
const cleanup=()=>{if(frontend&&!frontend.killed)frontend.kill();if(!backend.killed)backend.kill()};
backend.stdout.on('data',buf=>{const line=buf.toString();process.stdout.write(line);if(!started&&line.includes('local backend on')){started=true;frontend=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5273','--strictPort'],{cwd:process.cwd(),stdio:'inherit',windowsHide:true});frontend.on('exit',code=>{cleanup();process.exitCode=code||0})}});
backend.stderr.pipe(process.stderr);
backend.on('exit',code=>{if(!started){console.error('연결 서버를 시작하지 못했습니다. 이미 실행 중인 앱이나 포트 상태를 확인해 주세요.');process.exitCode=code||1}else{console.error('연결 서버가 종료됐습니다.');if(frontend)frontend.kill()}});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{cleanup();process.exit()});
