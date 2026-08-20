import { spawn } from 'node:child_process';

const PORT = 4321;
const BASE = `http://127.0.0.1:${PORT}`;

function parse(body) {
	const count = body.match(/count:\s*(\d+)/)?.[1] ?? null;
	const nonce = body.match(/nonce:\s*([0-9a-f-]+)/i)?.[1] ?? null;
	return { count, nonce };
}

async function hit(path, headers = {}) {
	const res = await fetch(`${BASE}${path}`, { headers });
	const body = parse(await res.text());
	return {
		status: res.status,
		cache: res.headers.get('x-astro-cache'),
		cookies: res.headers.getSetCookie(),
		...body,
	};
}

function cookieHeader(setCookie) {
	return setCookie.map((c) => c.split(';', 1)[0]).join('; ');
}

async function waitForServer(child) {
	return new Promise((resolve, reject) => {
		let buf = '';
		const onData = (chunk) => {
			buf += chunk.toString();
			if (buf.includes('localhost') || buf.includes(`:${PORT}`)) {
				cleanup();
				resolve();
			}
		};
		const onExit = (code) => {
			cleanup();
			reject(new Error(`preview exited ${code}\n${buf}`));
		};
		const cleanup = () => {
			child.stdout?.off('data', onData);
			child.stderr?.off('data', onData);
			child.off('exit', onExit);
		};
		child.stdout?.on('data', onData);
		child.stderr?.on('data', onData);
		child.on('exit', onExit);
		setTimeout(() => {
			cleanup();
			reject(new Error(`preview did not start\n${buf}`));
		}, 20_000);
	});
}

function line(label, row) {
	const cookies = row.cookies.map((c) => c.split(';', 1)[0]).join(', ') || '(none)';
	console.log(
		`${label.padEnd(28)} cache=${String(row.cache).padEnd(5)} count=${String(row.count).padEnd(4)} nonce=${String(row.nonce)} cookies=${cookies}`,
	);
}

const child = spawn('pnpm', ['exec', 'astro', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], {
	stdio: ['ignore', 'pipe', 'pipe'],
});

try {
	await waitForServer(child);

	console.log('--- /plain ---');
	const p1 = await hit('/plain');
	const p2 = await hit('/plain');
	line('1st', p1);
	line('2nd', p2);
	const plainWorks = p2.cache === 'HIT' && p2.nonce === p1.nonce;
	console.log(plainWorks ? 'ok  cache HIT' : 'fail  /plain was not cached');

	console.log('\n--- /session ---');
	const s1 = await hit('/session');
	const s2anon = await hit('/session');
	const s2same = await hit('/session', { cookie: cookieHeader(s1.cookies) });
	line('1st (no cookie)', s1);
	line('2nd (no cookie)', s2anon);
	line('2nd (same session)', s2same);
	const sessionCached = s2anon.cache === 'HIT' && s2anon.nonce === s1.nonce;
	const sessionStuck = s2same.count === s1.count;
	console.log(
		sessionCached || sessionStuck
			? `bug  2nd is ${s2anon.cache}, same nonce=${sessionCached}, count stuck=${sessionStuck}`
			: 'ok  /session was not cached',
	);

	console.log('\n--- /cookies ---');
	const c1 = await hit('/cookies');
	const c2 = await hit('/cookies');
	line('1st', c1);
	line('2nd', c2);
	const cookiesCached = c2.cache === 'HIT' && c2.nonce === c1.nonce;
	console.log(cookiesCached ? 'bug  Astro.cookies.set() response was cached' : 'ok  /cookies was not cached');

	console.log('\n--- /header-cookie ---');
	const h1 = await hit('/header-cookie');
	const h2 = await hit('/header-cookie');
	line('1st', h1);
	line('2nd', h2);
	const headerCached = h2.cache === 'HIT' && h2.nonce === h1.nonce;
	console.log(headerCached ? 'bug  Response Set-Cookie was cached' : 'ok  Set-Cookie skipped the cache');

	if (!plainWorks || sessionCached || sessionStuck || cookiesCached) {
		process.exitCode = 1;
	}
} finally {
	child.kill('SIGTERM');
}
