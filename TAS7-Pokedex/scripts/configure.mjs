import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const base = (process.env.POKE_API_URL || 'https://pokeapi.co/api/v2').replace(/\/+$/, '');
const url = new URL(base);
if (!['https:', 'http:'].includes(url.protocol)) {
  throw new Error('POKE_API_URL debe ser una URL HTTP o HTTPS');
}

mkdirSync('src/environments', { recursive: true });
writeFileSync('src/environments/environment.ts',
  'export const environment = ' + JSON.stringify({ pokeApiUrl: base }) + ';\n');
