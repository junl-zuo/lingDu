import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import { URL } from 'node:url';

const PORT = Number(process.env.WIFI_PORT || 4321);

/** In-memory staging queue for Wi-Fi transferred files */
const pendingFiles = new Map();

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips.length ? ips : ['127.0.0.1'];
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-File-Name');
}

const UPLOAD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>灵读（LingDu）· 局域网 Wi-Fi 传书</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f8fafc; color: #0f172a; min-height: 100vh;
      display: flex; align-items: center; justify-content: center; padding: 24px;
    }
    .card {
      width: 100%; max-width: 560px; background: #fff; border-radius: 20px;
      padding: 32px; box-shadow: 0 20px 50px rgba(15,23,42,0.08); border: 1px solid #e2e8f0;
    }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p { margin: 0 0 24px; color: #64748b; font-size: 14px; line-height: 1.6; }
    .drop {
      border: 2px dashed #cbd5e1; border-radius: 16px; padding: 40px 20px;
      text-align: center; cursor: pointer; transition: all 0.2s; background: #f8fafc;
    }
    .drop.over { border-color: #2563eb; background: #eff6ff; }
    .btn {
      display: inline-block; margin-top: 12px; padding: 10px 20px; border-radius: 10px;
      background: #2563eb; color: #fff; font-weight: 600; font-size: 14px;
    }
    #list { margin-top: 20px; display: flex; flex-direction: column; gap: 10px; }
    .item {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 14px; border-radius: 10px; background: #f1f5f9; font-size: 13px;
    }
    .ok { color: #16a34a; font-weight: 600; }
    .err { color: #dc2626; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h1>📚 灵读（LingDu）· 局域网传书</h1>
    <p>将 TXT、Markdown、PDF、Word (.docx)、Excel (.xlsx/.csv) 或 灵笔整书备份包 (.vsbook.json) 拖拽到下方，即可自动推送至手机/平板灵读书架。</p>
    <div id="drop" class="drop">
      <div>拖拽文件到这里，或点击选择文件</div>
      <div class="btn">选择本地文档</div>
      <input id="input" type="file" multiple accept=".epub,.txt,.md,.markdown,.pdf,.docx,.xlsx,.xls,.csv,.json,.vsbook.json" style="display:none" />
    </div>
    <div id="list"></div>
  </div>
  <script>
    const drop = document.getElementById('drop');
    const input = document.getElementById('input');
    const list = document.getElementById('list');
    drop.onclick = () => input.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); uploadFiles(e.dataTransfer.files); };
    input.onchange = () => uploadFiles(input.files);
    async function uploadFiles(files) {
      for (const file of files) {
        const row = document.createElement('div');
        row.className = 'item';
        row.innerHTML = '<span>' + file.name + '</span><span>上传中...</span>';
        list.prepend(row);
        try {
          const res = await fetch('/api/wifi/upload', {
            method: 'POST',
            headers: {
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name),
            },
            body: await file.arrayBuffer(),
          });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          row.lastChild.className = 'ok';
          row.lastChild.textContent = '已发送至书架';
        } catch (err) {
          row.lastChild.className = 'err';
          row.lastChild.textContent = '失败: ' + err.message;
        }
      }
    }
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (pathname === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(UPLOAD_HTML);
    return;
  }

  if (pathname === '/api/wifi/info' && req.method === 'GET') {
    const ips = getLocalIPs();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        port: PORT,
        ips,
        urls: ips.map((ip) => `http://${ip}:${PORT}`),
        pendingCount: pendingFiles.size,
      })
    );
    return;
  }

  if (pathname === '/api/wifi/upload' && req.method === 'POST') {
    const chunks = [];
    let total = 0;
    const maxBytes = 80 * 1024 * 1024; // 80MB
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total <= maxBytes) chunks.push(chunk);
    });
    req.on('end', () => {
      if (total > maxBytes) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'File too large (max 80MB)' }));
        return;
      }
      const rawName = req.headers['x-file-name'];
      const fileName = rawName ? decodeURIComponent(String(rawName)) : `upload-${Date.now()}.txt`;
      const buffer = Buffer.concat(chunks);
      const id = crypto.randomUUID();
      pendingFiles.set(id, {
        id,
        fileName,
        mimeType: req.headers['content-type'] || 'application/octet-stream',
        size: buffer.length,
        uploadedAt: Date.now(),
        buffer,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id, fileName, size: buffer.length }));
    });
    return;
  }

  if (pathname === '/api/wifi/files' && req.method === 'GET') {
    const list = Array.from(pendingFiles.values()).map(({ buffer, ...meta }) => meta);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ files: list }));
    return;
  }

  if (pathname.startsWith('/api/wifi/files/')) {
    const id = pathname.replace('/api/wifi/files/', '');
    const item = pendingFiles.get(id);
    if (!item) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': item.mimeType,
        'X-File-Name': encodeURIComponent(item.fileName),
      });
      res.end(item.buffer);
      return;
    }
    if (req.method === 'DELETE') {
      pendingFiles.delete(id);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ deleted: true }));
      return;
    }
  }

  if (pathname === '/api/fetch-url' && req.method === 'GET') {
    const target = parsedUrl.searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid http(s) URL' }));
      return;
    }
    try {
      const upstream = await fetch(target, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
      });
      if (!upstream.ok) {
        res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Upstream HTTP ${upstream.status}` }));
        return;
      }
      const arrayBuf = await upstream.arrayBuffer();
      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(Buffer.from(arrayBuf));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: String(err.message || err) }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIPs();
  console.log(`\n📚 灵读（LingDu）· 局域网 Wi-Fi 传书服务已启动:`);
  ips.forEach((ip) => console.log(`   ➜  http://${ip}:${PORT}`));
  console.log('');
});
