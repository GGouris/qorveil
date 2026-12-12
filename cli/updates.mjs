import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = 'GGouris/qorveil';
const endpoint = 'https://api.github.com/repos/' + repo + '/releases';
const root = fileURLToPath(new URL('../', import.meta.url));
const tag = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+[a-zA-Z0-9.-]+)?$/;

export function compare(a, b) {
  const left = tag.exec(a), right = tag.exec(b);
  for (let i = 1; i <= 3; i++) {
    if (left[i] !== right[i]) return BigInt(left[i]) > BigInt(right[i]) ? 1 : -1;
  }
  if (!left[4] || !right[4]) return Number(!left[4]) - Number(!right[4]);
  const x = left[4].split('.'), y = right[4].split('.');
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const nx = /^\d+$/.test(x[i]), ny = /^\d+$/.test(y[i]);
    if (nx !== ny) return nx ? -1 : 1;
    if (nx) return BigInt(x[i]) > BigInt(y[i]) ? 1 : -1;
    return x[i] > y[i] ? 1 : -1;
  }
  return x.length - y.length;
}

export async function check(version, signal, request = fetch) {
  try {
    const response = await request(endpoint + '?per_page=100', {
      signal: AbortSignal.any([AbortSignal.timeout(15000), signal]),
      headers: {Accept:'application/vnd.github+json', 'User-Agent':'Qorveil-Devnet/' + version}
    });
    if (!response.ok) {
      if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0')
        return {status:'GitHub rate limit reached · Retry later'};
      return {status:'GitHub returned HTTP ' + response.status};
    }
    const releases = await response.json();
    if (!Array.isArray(releases)) return {status:'Invalid GitHub response'};
    const dev = Boolean(tag.exec(version)[4]);
    const candidates = releases.filter(r => !r.draft && tag.test(r.tag_name) &&
      (dev || (!r.prerelease && !tag.exec(r.tag_name)[4])));
    if (!candidates.length) return {status: releases.length ? 'No compatible releases' : 'No releases published yet'};
    const release = candidates.sort((a,b)=>compare(b.tag_name,a.tag_name))[0];
    const latest = release.tag_name.replace(/^v/,'');
    const diff = compare(latest, version);
    if (diff <= 0) return {status: (diff === 0 ? 'Up to date' : 'Local build ahead') + ' · Latest v' + latest};
    const name = 'Qorveil-Devnet-v' + latest + '.zip';
    const url = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/' + name;
    const asset = release.assets?.find(a => a.name === name && a.browser_download_url === url);
    const valid = asset?.state === 'uploaded' && /^sha256:[0-9a-f]{64}$/.test(asset.digest)
      && asset.size > 0 && asset.size <= 64*1024*1024;
    return {status:'Update available · Latest v' + latest, latest, asset:valid ? asset : null};
  } catch (error) {
    if (error.name === 'TimeoutError') return {status:'GitHub timed out · Retry later'};
    if (['ENETUNREACH','ENOTFOUND','EAI_AGAIN','EHOSTUNREACH'].includes(error.cause?.code))
      return {status:'Offline · GitHub unreachable'};
    return {status:'Cannot reach GitHub · Check connection'};
  }
}

export async function install({asset,latest}, request=fetch, parent=dirname(root)) {
  if (!asset || !tag.test(latest)) throw Error('No verified package available');
  const destination = join(parent, 'Qorveil-Devnet-v' + latest);
  const stage = await mkdtemp(join(parent,'.qorveil-'));
  try {
    const zip = join(stage,'package.zip'), folder = join(stage,'app');
    const response = await request(asset.browser_download_url,{signal:AbortSignal.timeout(90000)});
    if (!response.ok) throw Error('Download failed · HTTP ' + response.status);
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > asset.size) throw Error('Unexpected download size');
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (bytes !== asset.size || 'sha256:'+createHash('sha256').update(data).digest('hex') !== asset.digest)
      throw Error('Package checksum mismatch');
    await writeFile(zip,data);
    const windows = process.platform === 'win32';
    const entries = execFileSync(windows?'tar.exe':'unzip',windows?['-tf',zip]:['-Z1',zip],{encoding:'utf8'});
    for (const entry of entries.trim().split(/\r?\n/)) {
      if (!/^[\w./-]+$/.test(entry) || entry.startsWith('/') || entry.split('/').includes('..'))
        throw Error('Invalid package path');
    }
    if (windows) {
      await mkdir(folder);
      execFileSync('tar.exe',['-xf',zip,'-C',folder],{windowsHide:true});
    } else execFileSync('unzip',['-q',zip,'-d',folder]);
    const pkg = JSON.parse(await readFile(join(folder,'cli/package.json'),'utf8'));
    if (pkg.version !== latest || pkg.name !== 'qorveil-cli') throw Error('Package version mismatch');
    for (const file of ['cli/qorveil.mjs','wallet/server.cjs','wallet/app.js','wallet/index.html']) {
      if (!(await stat(join(folder,file))).isFile()) throw Error('Incomplete package');
    }
    await rename(folder,destination);
    return destination;
  } finally {
    await rm(stage,{recursive:true,force:true});
  }
}
