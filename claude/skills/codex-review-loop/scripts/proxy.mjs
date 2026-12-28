// Lets the lanes reach the hosts in ALLOW (and their subdomains) on port 443, and nothing else.
import http from 'node:http'
import net from 'node:net'

const allowed = (process.env.ALLOW ?? '').split(/\s+/).filter(Boolean)
const ok = (host) => allowed.some((name) => host === name || host.endsWith(`.${name}`))

const server = http.createServer((req, res) => {
  console.log('DENY', req.url)
  res.writeHead(403).end()
})
server.on('connect', (req, client, head) => {
  const [host, port] = req.url.split(':')
  if (!ok(host) || port !== '443') {
    console.log('DENY', req.url)
    return client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
  }
  const upstream = net.connect(443, host, () => {
    client.write('HTTP/1.1 200 OK\r\n\r\n')
    upstream.write(head)
    upstream.pipe(client)
    client.pipe(upstream)
  })
  upstream.on('error', () => client.destroy())
  client.on('error', () => upstream.destroy())
})
server.listen(3128)
