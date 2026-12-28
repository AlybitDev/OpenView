import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer } from './app.ts'
import { loadConfig, loopbackMcpUrl } from './config.ts'

describe('createServer', () => {
  it('answers the health check', async () => {
    const app = await createServer()
    const response = await app.inject({ method: 'GET', url: '/api/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ok' })
    await app.close()
  })

  it('returns JSON for unknown API routes', async () => {
    const app = await createServer()
    const response = await app.inject({ url: '/api/nope' })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ error: 'not_found' })
    await app.close()
  })

  it('returns JSON for the bare API root', async () => {
    const app = await createServer()
    for (const url of ['/api', '/api?probe=1']) {
      const response = await app.inject({ url })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toMatchObject({ error: 'not_found' })
    }
    await app.close()
  })

  it('does not fall back to sendFile when static serving is disabled', async () => {
    const app = await createServer({ serveStatic: false, webDist: '/tmp/whatever' })
    const response = await app.inject({ url: '/' })

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({ error: 'internal_error' })
    await app.close()
  })

  it('explains that the web build is missing', async () => {
    const app = await createServer({ serveStatic: true, webDist: '/definitely/not/here' })
    const response = await app.inject({ url: '/' })

    expect(response.statusCode).toBe(503)
    expect(response.body).toContain('npm run build')
    await app.close()
  })

  describe('with a web build', () => {
    let webDist = ''

    beforeAll(async () => {
      webDist = await mkdtemp(join(tmpdir(), 'openview-web-'))
      await writeFile(join(webDist, 'index.html'), '<!doctype html><title>OpenView</title>')
      await mkdir(join(webDist, 'assets'))
      await writeFile(join(webDist, 'assets', 'app.js'), 'console.log("app")')
    })

    afterAll(async () => {
      await rm(webDist, { recursive: true, force: true })
    })

    it('serves the shell for client-side routes', async () => {
      const app = await createServer({ serveStatic: true, webDist })
      const response = await app.inject({ url: '/charts/btcusdt' })

      expect(response.statusCode).toBe(200)
      expect(response.body).toContain('OpenView')
      await app.close()
    })

    it('serves static assets', async () => {
      const app = await createServer({ serveStatic: true, webDist })
      const response = await app.inject({ url: '/assets/app.js' })

      expect(response.statusCode).toBe(200)
      expect(response.body).toContain('console.log')
      await app.close()
    })

    it('still 404s unknown API routes', async () => {
      const app = await createServer({ serveStatic: true, webDist })
      const response = await app.inject({ url: '/api/nope' })

      expect(response.statusCode).toBe(404)
      expect(response.json()).toMatchObject({ error: 'not_found' })
      await app.close()
    })
  })
})

describe('loadConfig', () => {
  it('defaults to localhost:8787 in production mode', () => {
    const config = loadConfig({})

    expect(config.port).toBe(8787)
    expect(config.host).toBe('127.0.0.1')
    expect(config.serveStatic).toBe(true)
    expect(config.webDist.endsWith(join('apps', 'web', 'dist'))).toBe(true)
  })

  it('reads PORT, HOST and NODE_ENV', () => {
    const config = loadConfig({ PORT: '9000', HOST: '0.0.0.0', NODE_ENV: 'development' })

    expect(config.port).toBe(9000)
    expect(config.host).toBe('0.0.0.0')
    expect(config.serveStatic).toBe(false)
  })

  it('selects the exchange from EXCHANGE', () => {
    expect(loadConfig({}).exchange).toBe('binance')
    expect(loadConfig({ EXCHANGE: 'binance_us' }).exchange).toBe('binance_us')
    expect(loadConfig({ EXCHANGE: 'binance-us' }).exchange).toBe('binance_us')
    expect(loadConfig({ EXCHANGE: ' Binance.US ' }).exchange).toBe('binance_us')
    expect(loadConfig({ EXCHANGE: 'unknown' }).exchange).toBe('binance')
    expect(loadConfig({ EXCHANGE: '__proto__' }).exchange).toBe('binance')
  })

  it('falls back on an invalid port', () => {
    expect(loadConfig({ PORT: 'not-a-port' }).port).toBe(8787)
    expect(loadConfig({ PORT: '70000' }).port).toBe(8787)
  })
})

describe('loopbackMcpUrl', () => {
  it('uses loopback, and has no answer for one particular network address', () => {
    expect(loopbackMcpUrl({ host: '0.0.0.0', port: 1 })).toBe('http://127.0.0.1:1/mcp')
    expect(loopbackMcpUrl({ host: '::1', port: 1 })).toBe('http://[::1]:1/mcp')
    expect(loopbackMcpUrl({ host: '192.168.1.5', port: 1 })).toBe('')
  })
})
