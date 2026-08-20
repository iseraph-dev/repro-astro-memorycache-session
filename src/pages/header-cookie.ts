import type { APIContext } from 'astro';

export const prerender = false;

export function GET({ cache }: APIContext) {
	cache.set({ maxAge: 300 });
	const nonce = crypto.randomUUID();
	return new Response(`nonce: ${nonce}\n`, {
		headers: {
			'content-type': 'text/plain; charset=utf-8',
			'set-cookie': 'manual=1; Path=/',
		},
	});
}
