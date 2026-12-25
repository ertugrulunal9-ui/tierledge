import type { APIRoute } from 'astro';
import { imageName, SHARE_CARDS, type ShareCard } from '../../lib/shareCards';
import { cardPng } from '../../lib/shareImage';

export const getStaticPaths = () => [...SHARE_CARDS].map(([path, card]) => ({ params: { path: imageName(path) }, props: { card } }));

export const GET: APIRoute<{ card: ShareCard }> = async ({ props }) => new Response(new Uint8Array(await cardPng(props.card)), { headers: { 'Content-Type': 'image/png' } });
